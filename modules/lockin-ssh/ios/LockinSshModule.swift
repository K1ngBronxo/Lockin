import ExpoModulesCore
import UIKit

private struct SshError: LocalizedError, CustomStringConvertible {
  let message: String
  var errorDescription: String? { message }
  var description: String { message }
}

/// Runs a core call with an error buffer and turns the message into an error.
private func withError<T>(_ body: (UnsafeMutablePointer<CChar>) -> T?) throws -> T {
  var err = [CChar](repeating: 0, count: Int(LK_ERR_SIZE))
  if let value = err.withUnsafeMutableBufferPointer({ body($0.baseAddress!) }) { return value }
  let message = String(cString: err)
  throw SshError(message: message.isEmpty ? "The SSH request failed" : message)
}

private func check(_ body: (UnsafeMutablePointer<CChar>) -> Int32) throws {
  _ = try withError { body($0) == LK_OK ? true : nil } as Bool
}

/// Owns one core session. Every operation keeps a strong reference, so the
/// memory goes away only after the last running call returns.
private final class Connection {
  let raw: OpaquePointer
  init(raw: OpaquePointer) { self.raw = raw }
  deinit {
    lk_disconnect(raw)
    lk_free(raw)
  }
}

private final class ShellSink {
  let emit: (String) -> Void
  init(emit: @escaping (String) -> Void) { self.emit = emit }
}

private final class Shell {
  let connection: Connection
  let sessionId: String
  private let sink: ShellSink
  /// Serial, so keystrokes stay in order and nothing runs after close.
  private let queue = DispatchQueue(label: "lockin.shell", qos: .userInitiated)
  private var raw: OpaquePointer?

  init(connection: Connection, sessionId: String, cols: Int, rows: Int, emit: @escaping (String) -> Void) throws {
    self.connection = connection
    self.sessionId = sessionId
    let sink = ShellSink(emit: emit)
    self.sink = sink
    let context = Unmanaged.passUnretained(sink).toOpaque()
    raw = try withError { err in
      lk_shell_open(connection.raw, Int32(cols), Int32(rows), { context, data, length in
        guard let context, let data, length > 0 else { return }
        let bytes = UnsafeRawBufferPointer(start: data, count: length)
        Unmanaged<ShellSink>.fromOpaque(context).takeUnretainedValue().emit(String(decoding: bytes, as: UTF8.self))
      }, context, err)
    }
  }

  // No queue here: this can run on the queue itself, and nobody else is left.
  deinit { if let raw { lk_shell_close(raw) } }

  /// Queued at once, so writes reach the server in the order they were made.
  func write(_ text: String, done: @escaping (Error?) -> Void) {
    queue.async {
      do {
        guard let raw = self.raw else { throw SshError(message: "SHELL_NOT_FOUND") }
        let bytes = Array(text.utf8)
        try check { err in
          bytes.withUnsafeBytes { lk_shell_write(raw, $0.bindMemory(to: CChar.self).baseAddress, bytes.count, err) }
        }
        done(nil)
      } catch {
        done(error)
      }
    }
  }

  func resize(cols: Int, rows: Int) -> Bool {
    queue.sync {
      guard let raw else { return false }
      return lk_shell_resize(raw, Int32(cols), Int32(rows)) == LK_OK
    }
  }

  func close() {
    queue.sync {
      if let raw { lk_shell_close(raw) }
      raw = nil
    }
  }
}

private final class Transfer {
  let step: (UInt64) -> Bool
  init(step: @escaping (UInt64) -> Bool) { self.step = step }
}

private let transferCallback: lk_progress_cb = { context, count in
  guard let context else { return 1 }
  return Unmanaged<Transfer>.fromOpaque(context).takeUnretainedValue().step(count) ? 1 : 0
}

/// Thread-safe tables shared by the module's worker threads.
private final class State {
  private let lock = NSLock()
  private var sessions: [String: Connection] = [:]
  private var shells: [String: Shell] = [:]
  private var cancelled: Set<String> = []

  private func locked<T>(_ body: () -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    return body()
  }

  func add(_ connection: Connection) -> String {
    let id = UUID().uuidString
    locked { sessions[id] = connection }
    return id
  }

  func session(_ id: String) throws -> Connection {
    guard let found = locked({ sessions[id] }) else { throw SshError(message: "SESSION_NOT_FOUND") }
    guard lk_is_alive(found.raw) != 0 else { throw SshError(message: "SESSION_DISCONNECTED") }
    return found
  }

  func remove(session id: String) -> (Connection?, [Shell]) {
    locked {
      let owned = shells.filter { $0.value.sessionId == id }
      owned.keys.forEach { shells[$0] = nil }
      return (sessions.removeValue(forKey: id), Array(owned.values))
    }
  }

  func sessionIds() -> [String] { locked { Array(sessions.keys) } }

  func set(shell: Shell, for tab: String) { locked { shells[tab] = shell } }
  func shell(_ tab: String) -> Shell? { locked { shells[tab] } }
  func removeShell(_ tab: String) -> Shell? { locked { shells.removeValue(forKey: tab) } }

  func cancel(_ id: String) { locked { _ = cancelled.insert(id) } }
  func isCancelled(_ id: String) -> Bool { locked { cancelled.contains(id) } }
  func clearCancel(_ id: String) { locked { _ = cancelled.remove(id) } }
}

private func cleanPath(_ raw: String) -> String {
  var stack: [Substring] = []
  for part in raw.replacingOccurrences(of: "\\", with: "/").split(separator: "/") where part != "." {
    if part == ".." { _ = stack.popLast() } else { stack.append(part) }
  }
  return "/" + stack.joined(separator: "/")
}

private func childPath(_ dir: String, _ name: String) throws -> String {
  let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
  if clean.isEmpty || clean.contains("/") || clean == "." || clean == ".." {
    throw SshError(message: "Invalid file or folder name")
  }
  let base = cleanPath(dir)
  return base == "/" ? "/\(clean)" : "\(base)/\(clean)"
}

private final class EntryList {
  let base: String
  var items: [[String: Any]] = []
  init(base: String) { self.base = base }

  func add(_ entry: lk_entry) {
    let name = String(cString: entry.name)
    let kind = entry.mode & 0o170000
    let isDir = kind == 0o040000
    let isLink = kind == 0o120000
    let bits = Array("rwxrwxrwx")
    let flags = String((0..<9).map { entry.mode & (0o400 >> UInt32($0)) != 0 ? bits[$0] : "-" })
    items.append([
      "name": name,
      "path": base == "/" ? "/\(name)" : "\(base)/\(name)",
      "type": isDir ? "dir" : isLink ? "symlink" : "file",
      "size": Double(entry.size),
      "modifiedAt": Double(entry.mtime) * 1000,
      "permissions": (isDir ? "d" : isLink ? "l" : "-") + flags,
      "octal": String(format: "%03o", entry.mode & 0o777)
    ])
  }
}

/// Asks iOS for time to finish a transfer after the app leaves the screen.
private final class BackgroundTime {
  private var id = UIBackgroundTaskIdentifier.invalid
  init(_ name: String) {
    DispatchQueue.main.async {
      self.id = UIApplication.shared.beginBackgroundTask(withName: name) { self.end() }
    }
  }
  func end() {
    DispatchQueue.main.async {
      guard self.id != .invalid else { return }
      UIApplication.shared.endBackgroundTask(self.id)
      self.id = .invalid
    }
  }
}

public class LockinSshModule: Module {
  private let state = State()
  private let queue = DispatchQueue(label: "lockin.ssh", qos: .userInitiated, attributes: .concurrent)

  private func run(_ promise: Promise, _ body: @escaping () throws -> Any) {
    queue.async {
      do {
        promise.resolve(try body())
      } catch {
        promise.reject("ERR_LOCKIN_SSH", error.localizedDescription)
      }
    }
  }

  private func close(session id: String) {
    let (connection, shells) = state.remove(session: id)
    if let connection { lk_disconnect(connection.raw) }
    shells.forEach { $0.close() }
  }

  public func definition() -> ModuleDefinition {
    Name("LockinSsh")
    Events("onShellOutput", "onUploadProgress")

    OnDestroy {
      self.state.sessionIds().forEach { self.close(session: $0) }
    }

    AsyncFunction("connectPasswordless") { (host: String, port: Int, username: String, promise: Promise) in
      self.run(promise) {
        let started = Date()
        let host = host.trimmingCharacters(in: .whitespacesAndNewlines)
        let user = username.trimmingCharacters(in: .whitespacesAndNewlines)
        let raw = try withError { lk_connect(host, Int32(port), user, 15000, $0) }
        let home = cleanPath(String(cString: lk_home(raw)))
        return [
          "sessionId": self.state.add(Connection(raw: raw)),
          "host": host,
          "port": port,
          "username": user,
          "homeDir": home,
          "latencyMs": Int(Date().timeIntervalSince(started) * 1000)
        ]
      }
    }

    AsyncFunction("disconnect") { (sessionId: String, promise: Promise) in
      self.run(promise) {
        self.close(session: sessionId)
        return true
      }
    }

    AsyncFunction("ping") { (sessionId: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        return try withError { err -> Int? in
          let ms = lk_ping(s.raw, 8000, err)
          return ms < 0 ? nil : Int(ms)
        }
      }
    }

    AsyncFunction("listDirectory") { (sessionId: String, remotePath: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        let list = EntryList(base: cleanPath(remotePath))
        try check { err in
          lk_list(s.raw, list.base, { context, entry in
            guard let context, let entry else { return }
            Unmanaged<EntryList>.fromOpaque(context).takeUnretainedValue().add(entry.pointee)
          }, Unmanaged.passUnretained(list).toOpaque(), err)
        }
        return ["path": list.base, "entries": list.items] as [String: Any]
      }
    }

    AsyncFunction("readFile") { (sessionId: String, remotePath: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        var data: UnsafeMutablePointer<CChar>?
        var length = 0
        try check { lk_read_file(s.raw, cleanPath(remotePath), 5 * 1024 * 1024, &data, &length, $0) }
        defer { free(data) }
        return String(decoding: UnsafeRawBufferPointer(start: data, count: length), as: UTF8.self)
      }
    }

    AsyncFunction("writeFile") { (sessionId: String, remotePath: String, content: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        let bytes = Array(content.utf8)
        try check { err in
          bytes.withUnsafeBytes {
            lk_write_file(s.raw, cleanPath(remotePath), $0.bindMemory(to: CChar.self).baseAddress, bytes.count, err)
          }
        }
        return true
      }
    }

    AsyncFunction("mkdir") { (sessionId: String, parentPath: String, name: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        let target = try childPath(parentPath, name)
        try check { lk_mkdir(s.raw, target, $0) }
        return target
      }
    }

    AsyncFunction("touch") { (sessionId: String, parentPath: String, name: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        let target = try childPath(parentPath, name)
        try check { lk_write_file(s.raw, target, "", 0, $0) }
        return target
      }
    }

    AsyncFunction("rename") { (sessionId: String, oldPath: String, newPath: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        try check { lk_rename(s.raw, cleanPath(oldPath), cleanPath(newPath), $0) }
        return true
      }
    }

    AsyncFunction("deletePath") { (sessionId: String, remotePath: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        try check { lk_remove(s.raw, cleanPath(remotePath), $0) }
        return true
      }
    }

    AsyncFunction("cancelUpload") { (transferId: String, promise: Promise) in
      self.state.cancel(transferId)
      promise.resolve(true)
    }

    AsyncFunction("uploadFile") {
      (sessionId: String, transferId: String, localUri: String, destDir: String, fileName: String, totalBytes: Double, promise: Promise) in
      self.run(promise) {
        defer { self.state.clearCancel(transferId) }
        let s = try self.state.session(sessionId)
        let target = try childPath(destDir, fileName)
        let url = localUri.hasPrefix("file:") ? URL(string: localUri) : URL(fileURLWithPath: localUri)
        guard let url else { throw SshError(message: "Unable to open the selected file") }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let background = BackgroundTime("Upload")
        defer { background.end() }

        let total = max(totalBytes, 1)
        let started = Date()
        var lastEmit = Date.distantPast
        let transfer = Transfer { [weak self] sent in
          guard let self, !self.state.isCancelled(transferId) else { return false }
          let now = Date()
          if now.timeIntervalSince(lastEmit) >= 0.12 || Double(sent) >= total {
            lastEmit = now
            self.sendEvent("onUploadProgress", [
              "transferId": transferId,
              "bytesSent": Double(sent),
              "totalBytes": total,
              "percent": min(100, Int(Double(sent) / total * 100)),
              "speedBytesPerSec": (Double(sent) / max(now.timeIntervalSince(started), 0.1)).rounded()
            ])
          }
          return true
        }
        try withExtendedLifetime(transfer) {
          try check {
            lk_upload(s.raw, url.path, target, transferCallback, Unmanaged.passUnretained(transfer).toOpaque(), $0)
          }
        }
        return target
      }
    }

    AsyncFunction("downloadFile") { (sessionId: String, remotePath: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        let remote = cleanPath(remotePath)
        let background = BackgroundTime("Download")
        defer { background.end() }
        // Documents is visible in the Files app, under On My iPhone.
        let folder = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let local = folder.appendingPathComponent((remote as NSString).lastPathComponent)
        let partial = folder.appendingPathComponent(".\(UUID().uuidString).part")
        try check { lk_download(s.raw, remote, partial.path, nil, nil, $0) }
        if FileManager.default.fileExists(atPath: local.path) {
          _ = try FileManager.default.replaceItemAt(local, withItemAt: partial)
        } else {
          try FileManager.default.moveItem(at: partial, to: local)
        }
        return local.absoluteString
      }
    }

    AsyncFunction("execCommand") { (sessionId: String, command: String, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        var out: UnsafeMutablePointer<CChar>?
        var errOut: UnsafeMutablePointer<CChar>?
        var outLength = 0
        var errLength = 0
        var code: Int32 = -1
        try check { lk_exec(s.raw, command, 14000, &out, &outLength, &errOut, &errLength, &code, $0) }
        defer {
          free(out)
          free(errOut)
        }
        return [
          "stdout": String(decoding: UnsafeRawBufferPointer(start: out, count: outLength), as: UTF8.self),
          "stderr": String(decoding: UnsafeRawBufferPointer(start: errOut, count: errLength), as: UTF8.self),
          "exitCode": Int(code)
        ] as [String: Any]
      }
    }

    AsyncFunction("openShell") { (sessionId: String, tabId: String, cols: Int, rows: Int, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        let shell = try Shell(connection: s, sessionId: sessionId, cols: cols, rows: rows) { [weak self] text in
          self?.sendEvent("onShellOutput", ["tabId": tabId, "data": text])
        }
        self.state.set(shell: shell, for: tabId)
        return true
      }
    }

    AsyncFunction("writeShell") { (tabId: String, data: String, promise: Promise) in
      guard let shell = self.state.shell(tabId) else {
        promise.reject("ERR_LOCKIN_SSH", "SHELL_NOT_FOUND")
        return
      }
      shell.write(data) { error in
        if let error { promise.reject("ERR_LOCKIN_SSH", error.localizedDescription) } else { promise.resolve(true) }
      }
    }

    AsyncFunction("resizeShell") { (tabId: String, cols: Int, rows: Int, promise: Promise) in
      self.run(promise) { self.state.shell(tabId)?.resize(cols: cols, rows: rows) ?? false }
    }

    AsyncFunction("closeShell") { (tabId: String, promise: Promise) in
      self.run(promise) {
        self.state.removeShell(tabId)?.close()
        return true
      }
    }

    AsyncFunction("startPortForward") { (sessionId: String, remotePort: Int, promise: Promise) in
      self.run(promise) {
        let s = try self.state.session(sessionId)
        return try withError { err -> Int? in
          let port = lk_forward_start(s.raw, Int32(remotePort), err)
          return port < 0 ? nil : Int(port)
        }
      }
    }

    AsyncFunction("stopPortForward") { (sessionId: String, localPort: Int, promise: Promise) in
      self.run(promise) {
        if let s = try? self.state.session(sessionId) { lk_forward_stop(s.raw, Int32(localPort)) }
        return true
      }
    }
  }
}
