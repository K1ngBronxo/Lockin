import { requireOptionalNativeModule } from 'expo-modules-core'

export interface NativeConnectResult {
  sessionId: string
  host: string
  port: number
  username: string
  homeDir: string
  latencyMs: number
}

export interface NativeFileEntry {
  name: string
  path: string
  type: 'dir' | 'file' | 'symlink'
  size: number
  modifiedAt: number
  permissions: string
  octal: string
}

export interface NativeExecResult {
  stdout: string
  stderr: string
  exitCode: number
}

export interface UploadProgressEvent {
  transferId: string
  bytesSent: number
  totalBytes: number
  percent: number
  speedBytesPerSec: number
}

export interface ShellOutputEvent {
  tabId: string
  data: string
}

export interface LockinSshNativeModule {
  connectPasswordless(host: string, port: number, username: string): Promise<NativeConnectResult>
  disconnect(sessionId: string): Promise<boolean>
  ping(sessionId: string): Promise<number>
  listDirectory(sessionId: string, remotePath: string): Promise<{ path: string; entries: NativeFileEntry[] }>
  readFile(sessionId: string, remotePath: string): Promise<string>
  writeFile(sessionId: string, remotePath: string, content: string): Promise<boolean>
  mkdir(sessionId: string, parentPath: string, name: string): Promise<string>
  touch(sessionId: string, parentPath: string, name: string): Promise<string>
  rename(sessionId: string, oldPath: string, newPath: string): Promise<boolean>
  deletePath(sessionId: string, remotePath: string): Promise<boolean>
  cancelUpload(transferId: string): Promise<boolean>
  uploadFile(
    sessionId: string,
    transferId: string,
    localUri: string,
    destDir: string,
    fileName: string,
    totalBytes: number,
  ): Promise<string>
  downloadFile(sessionId: string, remotePath: string): Promise<string>
  execCommand(sessionId: string, command: string): Promise<NativeExecResult>
  openShell(sessionId: string, tabId: string, cols: number, rows: number): Promise<boolean>
  writeShell(tabId: string, data: string): Promise<boolean>
  resizeShell(tabId: string, cols: number, rows: number): Promise<boolean>
  closeShell(tabId: string): Promise<boolean>
  startPortForward(sessionId: string, remotePort: number): Promise<number>
  stopPortForward(sessionId: string, localPort: number): Promise<boolean>
  addListener(eventName: 'onShellOutput', listener: (event: ShellOutputEvent) => void): { remove: () => void }
  addListener(eventName: 'onUploadProgress', listener: (event: UploadProgressEvent) => void): { remove: () => void }
}

const nativeModule = requireOptionalNativeModule<LockinSshNativeModule>('LockinSsh')

export default nativeModule
