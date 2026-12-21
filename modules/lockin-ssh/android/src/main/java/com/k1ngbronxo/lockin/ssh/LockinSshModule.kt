package com.k1ngbronxo.lockin.ssh

import android.net.Uri
import android.os.Environment
import com.jcraft.jsch.ChannelExec
import com.jcraft.jsch.ChannelSftp
import com.jcraft.jsch.ChannelShell
import com.jcraft.jsch.JSch
import com.jcraft.jsch.Session
import com.jcraft.jsch.SftpProgressMonitor
import com.jcraft.jsch.UserInfo
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.nio.charset.StandardCharsets
import java.security.Security
import java.util.UUID
import java.util.Vector
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import org.bouncycastle.jce.provider.BouncyCastleProvider

private class PasswordlessUserInfo : UserInfo {
  override fun getPassphrase(): String? = null
  override fun getPassword(): String = ""
  override fun promptPassword(message: String?): Boolean = true
  override fun promptPassphrase(message: String?): Boolean = false
  override fun promptYesNo(message: String?): Boolean = true
  override fun showMessage(message: String?) {}
}

private data class ActiveSshSession(
  val id: String,
  val host: String,
  val port: Int,
  val username: String,
  val session: Session,
  val sftp: ChannelSftp,
  val homeDir: String,
)

private data class ActiveShell(
  val tabId: String,
  val sessionId: String,
  val channel: ChannelShell,
  val outputStream: OutputStream,
  @Volatile var running: Boolean = true,
)

class LockinSshModule : Module() {
  init {
    try {
      Security.removeProvider("BC")
      Security.insertProviderAt(BouncyCastleProvider(), 1)
    } catch (_: Exception) {
    }
  }

  private val sessions = ConcurrentHashMap<String, ActiveSshSession>()
  private val shells = ConcurrentHashMap<String, ActiveShell>()
  private val cancelledUploads = ConcurrentHashMap.newKeySet<String>()
  private val executor = Executors.newCachedThreadPool()

  private fun sanitizePath(raw: String?): String {
    if (raw.isNullOrBlank()) return "/"
    val cleaned = raw.trim().replace('\\', '/')
    val prefixed = if (cleaned.startsWith("/")) cleaned else "/$cleaned"
    val parts = prefixed.split("/")
    val stack = ArrayList<String>()
    for (part in parts) {
      if (part.isEmpty() || part == ".") continue
      if (part == "..") {
        if (stack.isNotEmpty()) stack.removeAt(stack.size - 1)
      } else {
        stack.add(part)
      }
    }
    return if (stack.isEmpty()) "/" else "/" + stack.joinToString("/")
  }

  private fun joinPath(dir: String, name: String): String {
    val cleanDir = sanitizePath(dir)
    val cleanName = name.trim()
    if (cleanName.isEmpty() || cleanName.contains("/") || cleanName == "." || cleanName == "..") {
      throw IllegalArgumentException("Invalid file or folder name")
    }
    return if (cleanDir == "/") "/$cleanName" else "$cleanDir/$cleanName"
  }

  private fun modeToRwx(mode: Int): String {
    val p = mode and 0x1FF
    return buildString(9) {
      append(if ((p and 256) != 0) 'r' else '-')
      append(if ((p and 128) != 0) 'w' else '-')
      append(if ((p and 64) != 0) 'x' else '-')
      append(if ((p and 32) != 0) 'r' else '-')
      append(if ((p and 16) != 0) 'w' else '-')
      append(if ((p and 8) != 0) 'x' else '-')
      append(if ((p and 4) != 0) 'r' else '-')
      append(if ((p and 2) != 0) 'w' else '-')
      append(if ((p and 1) != 0) 'x' else '-')
    }
  }

  private fun requireSession(sessionId: String): ActiveSshSession {
    val s = sessions[sessionId] ?: throw IllegalStateException("SESSION_NOT_FOUND")
    if (!s.session.isConnected || !s.sftp.isConnected) {
      throw IllegalStateException("SESSION_DISCONNECTED")
    }
    return s
  }

  private fun deleteRecursive(sftp: ChannelSftp, path: String) {
    val attrs = sftp.lstat(path)
    if (attrs.isDir && !attrs.isLink) {
      @Suppress("UNCHECKED_CAST")
      val list = sftp.ls(path) as Vector<ChannelSftp.LsEntry>
      for (entry in list) {
        val name = entry.filename
        if (name == "." || name == "..") continue
        deleteRecursive(sftp, "$path/$name")
      }
      sftp.rmdir(path)
    } else {
      sftp.rm(path)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("LockinSsh")

    Events("onShellOutput", "onUploadProgress", "onSessionClosed")

    AsyncFunction("connectPasswordless") { host: String, port: Int, username: String ->
      val start = System.currentTimeMillis()
      val jsch = JSch()
      val session = jsch.getSession(username.trim(), host.trim(), port)
      session.userInfo = PasswordlessUserInfo()
      session.setPassword("")
      session.setConfig("StrictHostKeyChecking", "no")
      session.setConfig("PreferredAuthentications", "none,keyboard-interactive,password")
      session.serverAliveInterval = 15000
      session.serverAliveCountMax = 3
      session.connect(15000)

      val sftp = session.openChannel("sftp") as ChannelSftp
      sftp.connect(15000)
      val homeDir = sanitizePath(sftp.pwd())
      val latencyMs = (System.currentTimeMillis() - start).toInt()
      val id = UUID.randomUUID().toString()

      sessions[id] = ActiveSshSession(
        id = id,
        host = host.trim(),
        port = port,
        username = username.trim(),
        session = session,
        sftp = sftp,
        homeDir = homeDir,
      )

      mapOf(
        "sessionId" to id,
        "host" to host.trim(),
        "port" to port,
        "username" to username.trim(),
        "homeDir" to homeDir,
        "latencyMs" to latencyMs,
      )
    }

    AsyncFunction("disconnect") { sessionId: String ->
      val s = sessions.remove(sessionId)
      shells.values.filter { it.sessionId == sessionId }.forEach { sh ->
        sh.running = false
        try { sh.channel.disconnect() } catch (_: Exception) {}
        shells.remove(sh.tabId)
      }
      if (s != null) {
        try { s.sftp.disconnect() } catch (_: Exception) {}
        try { s.session.disconnect() } catch (_: Exception) {}
      }
      true
    }

    AsyncFunction("ping") { sessionId: String ->
      val s = requireSession(sessionId)
      val start = System.currentTimeMillis()
      synchronized(s.sftp) {
        s.sftp.pwd()
      }
      (System.currentTimeMillis() - start).toInt()
    }

    AsyncFunction("listDirectory") { sessionId: String, remotePath: String ->
      val s = requireSession(sessionId)
      val cleanPath = sanitizePath(remotePath)
      val items = ArrayList<Map<String, Any>>()

      synchronized(s.sftp) {
        @Suppress("UNCHECKED_CAST")
        val list = s.sftp.ls(cleanPath) as Vector<ChannelSftp.LsEntry>
        for (entry in list) {
          val name = entry.filename
          if (name == "." || name == "..") continue
          val attrs = entry.attrs
          val fullPath = if (cleanPath == "/") "/$name" else "$cleanPath/$name"
          val type = when {
            attrs.isLink -> "symlink"
            attrs.isDir -> "dir"
            else -> "file"
          }
          val perm = attrs.permissions and 0x1FF
          val prefix = if (attrs.isDir) "d" else if (attrs.isLink) "l" else "-"
          items.add(
            mapOf(
              "name" to name,
              "path" to fullPath,
              "type" to type,
              "size" to attrs.size,
              "modifiedAt" to (attrs.mTime.toLong() * 1000L),
              "permissions" to (prefix + modeToRwx(perm)),
              "octal" to String.format("%03o", perm),
            )
          )
        }
      }

      mapOf(
        "path" to cleanPath,
        "entries" to items,
      )
    }

    AsyncFunction("readFile") { sessionId: String, remotePath: String ->
      val s = requireSession(sessionId)
      val cleanPath = sanitizePath(remotePath)
      val bytes = synchronized(s.sftp) {
        val attrs = s.sftp.lstat(cleanPath)
        if (attrs.size > 5 * 1024 * 1024) {
          throw IllegalStateException("File exceeds 5 MB editor limit")
        }
        s.sftp.get(cleanPath).use { it.readBytes() }
      }
      String(bytes, StandardCharsets.UTF_8)
    }

    AsyncFunction("writeFile") { sessionId: String, remotePath: String, content: String ->
      val s = requireSession(sessionId)
      val cleanPath = sanitizePath(remotePath)
      val bytes = content.toByteArray(StandardCharsets.UTF_8)
      synchronized(s.sftp) {
        s.sftp.put(ByteArrayInputStream(bytes), cleanPath)
      }
      true
    }

    AsyncFunction("mkdir") { sessionId: String, parentPath: String, name: String ->
      val s = requireSession(sessionId)
      val target = joinPath(parentPath, name)
      synchronized(s.sftp) {
        s.sftp.mkdir(target)
      }
      target
    }

    AsyncFunction("touch") { sessionId: String, parentPath: String, name: String ->
      val s = requireSession(sessionId)
      val target = joinPath(parentPath, name)
      synchronized(s.sftp) {
        s.sftp.put(ByteArrayInputStream(ByteArray(0)), target)
      }
      target
    }

    AsyncFunction("rename") { sessionId: String, oldPath: String, newPath: String ->
      val s = requireSession(sessionId)
      synchronized(s.sftp) {
        s.sftp.rename(sanitizePath(oldPath), sanitizePath(newPath))
      }
      true
    }

    AsyncFunction("deletePath") { sessionId: String, remotePath: String ->
      val s = requireSession(sessionId)
      val target = sanitizePath(remotePath)
      if (target == "/") throw IllegalArgumentException("Refusing to delete root")
      synchronized(s.sftp) {
        deleteRecursive(s.sftp, target)
      }
      true
    }

    AsyncFunction("cancelUpload") { transferId: String ->
      cancelledUploads.add(transferId)
      true
    }

    AsyncFunction("uploadFile") { sessionId: String, transferId: String, localUri: String, destDir: String, fileName: String, totalBytes: Double ->
      val s = requireSession(sessionId)
      cancelledUploads.remove(transferId)
      val target = joinPath(destDir, fileName)
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      val uri = Uri.parse(localUri)
      val inputStream: InputStream = when (uri.scheme) {
        "content" -> context.contentResolver.openInputStream(uri)
          ?: throw IllegalStateException("Unable to open selected file")
        "file" -> File(uri.path ?: "").inputStream()
        else -> File(localUri).inputStream()
      }

      val startTime = System.currentTimeMillis()
      val total = totalBytes.toLong().coerceAtLeast(1L)

      val monitor = object : SftpProgressMonitor {
        private var transferred = 0L
        private var lastEmit = 0L

        override fun init(op: Int, src: String?, dest: String?, max: Long) {}

        override fun count(count: Long): Boolean {
          if (cancelledUploads.contains(transferId)) {
            return false
          }
          transferred += count
          val now = System.currentTimeMillis()
          if (now - lastEmit >= 120 || transferred >= total) {
            lastEmit = now
            val elapsedSec = ((now - startTime).coerceAtLeast(100L)) / 1000.0
            val speed = (transferred / elapsedSec).toLong()
            val percent = ((transferred.toDouble() / total.toDouble()) * 100.0).toInt().coerceIn(0, 100)
            sendEvent(
              "onUploadProgress",
              mapOf(
                "transferId" to transferId,
                "bytesSent" to transferred,
                "totalBytes" to total,
                "percent" to percent,
                "speedBytesPerSec" to speed,
              )
            )
          }
          return true
        }

        override fun end() {}
      }

      inputStream.use { stream ->
        synchronized(s.sftp) {
          s.sftp.put(stream, target, monitor, ChannelSftp.OVERWRITE)
        }
      }

      if (cancelledUploads.remove(transferId)) {
        try {
          synchronized(s.sftp) { s.sftp.rm(target) }
        } catch (_: Exception) {}
        throw IllegalStateException("UPLOAD_CANCELLED")
      }

      target
    }

    AsyncFunction("downloadFile") { sessionId: String, remotePath: String ->
      val s = requireSession(sessionId)
      val cleanPath = sanitizePath(remotePath)
      val fileName = cleanPath.substringAfterLast('/').ifEmpty { "download" }
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "LockIn")
      dir.mkdirs()
      val outFile = File(dir, fileName)
      synchronized(s.sftp) {
        FileOutputStream(outFile).use { fos ->
          s.sftp.get(cleanPath, fos)
        }
      }
      outFile.absolutePath
    }

    AsyncFunction("execCommand") { sessionId: String, command: String ->
      val s = requireSession(sessionId)
      val exec = s.session.openChannel("exec") as ChannelExec
      exec.setCommand(command)
      val stdout = ByteArrayOutputStream()
      val stderr = ByteArrayOutputStream()
      exec.outputStream = stdout
      exec.setErrStream(stderr)
      exec.connect(10000)

      val deadline = System.currentTimeMillis() + 12000L
      while (!exec.isClosed && System.currentTimeMillis() < deadline) {
        Thread.sleep(30)
      }
      val exitCode = exec.exitStatus
      exec.disconnect()

      mapOf(
        "stdout" to stdout.toString("UTF-8"),
        "stderr" to stderr.toString("UTF-8"),
        "exitCode" to exitCode,
      )
    }

    AsyncFunction("openShell") { sessionId: String, tabId: String, cols: Int, rows: Int ->
      val s = requireSession(sessionId)
      val channel = s.session.openChannel("shell") as ChannelShell
      channel.setPty(true)
      channel.setPtyType("xterm-256color")
      channel.setPtySize(cols, rows, cols * 8, rows * 16)
      val input = channel.inputStream
      val output = channel.outputStream
      channel.connect(10000)

      val active = ActiveShell(tabId, sessionId, channel, output)
      shells[tabId] = active

      executor.execute {
        val buf = ByteArray(4096)
        try {
          while (active.running && channel.isConnected) {
            val read = input.read(buf)
            if (read == -1) break
            if (read > 0) {
              val text = String(buf, 0, read, StandardCharsets.UTF_8)
              sendEvent("onShellOutput", mapOf("tabId" to tabId, "data" to text))
            }
          }
        } catch (_: Exception) {
        } finally {
          active.running = false
          shells.remove(tabId)
        }
      }
      true
    }

    AsyncFunction("writeShell") { tabId: String, data: String ->
      val sh = shells[tabId] ?: throw IllegalStateException("SHELL_NOT_FOUND")
      sh.outputStream.write(data.toByteArray(StandardCharsets.UTF_8))
      sh.outputStream.flush()
      true
    }

    AsyncFunction("resizeShell") { tabId: String, cols: Int, rows: Int ->
      val sh = shells[tabId] ?: return@AsyncFunction false
      sh.channel.setPtySize(cols, rows, cols * 8, rows * 16)
      true
    }

    AsyncFunction("closeShell") { tabId: String ->
      val sh = shells.remove(tabId)
      if (sh != null) {
        sh.running = false
        try { sh.channel.disconnect() } catch (_: Exception) {}
      }
      true
    }

    AsyncFunction("startPortForward") { sessionId: String, remotePort: Int ->
      val s = requireSession(sessionId)
      val assignedPort = s.session.setPortForwardingL(0, "127.0.0.1", remotePort)
      assignedPort
    }

    AsyncFunction("stopPortForward") { sessionId: String, localPort: Int ->
      val s = requireSession(sessionId)
      try {
        s.session.delPortForwardingL(localPort)
      } catch (_: Exception) {}
      true
    }
  }
}
