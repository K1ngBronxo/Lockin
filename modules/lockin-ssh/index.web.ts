/**
 * Web preview stand-in for the native SSH module. Metro only picks this file
 * for web builds, so it never ships in the installed apps. It returns plausible
 * data so every screen can be rendered and checked in a browser.
 */
import type { LockinSshNativeModule, NativeFileEntry, ShellOutputEvent, UploadProgressEvent } from './types'

export * from './types'

const now = Date.now()
const day = 86400000

const tree: Record<string, NativeFileEntry[]> = {
  '/root': [
    dir('/root/apps', 2 * 3600e3),
    dir('/root/backups', 3 * day),
    dir('/root/.ssh', 40 * day),
    dir('/root/logs', 600e3),
    file('/root/docker-compose.yml', 1840, day),
    file('/root/.bashrc', 3771, 90 * day),
    file('/root/deploy.sh', 912, 5 * day),
    file('/root/notes.md', 4210, 7200e3),
    file('/root/site.tar.gz', 48_211_993, 12 * day),
  ],
  '/root/apps': [dir('/root/apps/api', 3600e3), dir('/root/apps/web', 2 * day), file('/root/apps/README.md', 1203, 9 * day)],
}

function dir(path: string, age: number): NativeFileEntry {
  return { name: path.split('/').pop()!, path, type: 'dir', size: 4096, modifiedAt: now - age, permissions: 'drwxr-xr-x', octal: '755' }
}
function file(path: string, size: number, age: number): NativeFileEntry {
  return { name: path.split('/').pop()!, path, type: 'file', size, modifiedAt: now - age, permissions: '-rw-r--r--', octal: '644' }
}

type Listener = (e: any) => void
const listeners: Record<string, Set<Listener>> = { onShellOutput: new Set(), onUploadProgress: new Set() }
const emit = (name: string, e: ShellOutputEvent | UploadProgressEvent) => listeners[name]?.forEach((l) => l(e))

let tick = 0
let rx = 9_200_000_000
let tx = 1_400_000_000

const mock: LockinSshNativeModule = {
  async connectPasswordless(host, port, username) {
    await new Promise((r) => setTimeout(r, 400))
    return { sessionId: 'demo', host, port, username, homeDir: username === 'root' ? '/root' : `/home/${username}`, latencyMs: 38 }
  },
  async disconnect() {
    return true
  },
  async ping() {
    return 30 + Math.round(Math.random() * 20)
  },
  async listDirectory(_s, path) {
    const p = path === '~' ? '/root' : path
    return { path: p, entries: tree[p] ?? [] }
  },
  async readFile(_s, path) {
    if (path.endsWith('.yml'))
      return 'services:\n  api:\n    image: ghcr.io/acme/api:1.8.2\n    restart: unless-stopped\n    ports:\n      - "8080:8080"\n    env_file: .env\n  web:\n    image: nginx:1.27\n    ports:\n      - "80:80"\n'
    return `# ${path.split('/').pop()}\n\nTodo\n- rotate logs\n- renew certs before Jan 14\n`
  },
  async writeFile() {
    return true
  },
  async mkdir(_s, parent, name) {
    return `${parent}/${name}`
  },
  async touch(_s, parent, name) {
    return `${parent}/${name}`
  },
  async rename() {
    return true
  },
  async deletePath() {
    return true
  },
  async cancelUpload() {
    return true
  },
  async uploadFile(_s, transferId, _uri, destDir, fileName, total) {
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => setTimeout(r, 200))
      emit('onUploadProgress', { transferId, bytesSent: (total * i) / 10, totalBytes: total, percent: i * 10, speedBytesPerSec: 2_400_000 })
    }
    return `${destDir}/${fileName}`
  },
  async downloadFile(_s, path) {
    return `/downloads/${path.split('/').pop()}`
  },
  async execCommand(_s, command) {
    if (command.includes('CPU=')) {
      tick += 1
      rx += 1_800_000 + Math.random() * 900_000
      tx += 300_000 + Math.random() * 200_000
      const cpu = Math.max(3, Math.min(96, 22 + 14 * Math.sin(tick / 5) + Math.random() * 10))
      return {
        stdout: `CPU=${cpu.toFixed(1)}\nCORES=4\nLOAD=0.84 0.61 0.52\nMEM=2870 7951\nDISK=41% 32G/80G\nUP=12 days, 4 hours\nNET=${rx.toFixed(0)} ${tx.toFixed(0)}\n`,
        stderr: '',
        exitCode: 0,
      }
    }
    if (command.includes('ss -tulpn')) {
      return {
        stdout: [
          'PORT|0.0.0.0:80|users:(("nginx",pid=812,fd=6))',
          'PORT|0.0.0.0:8080|users:(("node",pid=1440,fd=21))',
          'PORT|127.0.0.1:5432|users:(("postgres",pid=990,fd=5))',
          'PROC|1440|18.4|184320|node /root/apps/api/dist/server.js',
          'PROC|990|3.1|98304|postgres: 16/main',
          'PROC|812|0.4|12288|nginx: master process /usr/sbin/nginx',
          'PROC|2211|1.2|40960|python3 -m http.server 9000',
        ].join('\n'),
        stderr: '',
        exitCode: 0,
      }
    }
    if (command.includes('speed_download')) return { stdout: '58125000 0.012', stderr: '', exitCode: 0 }
    return { stdout: '', stderr: '', exitCode: 0 }
  },
  async openShell(_s, tabId) {
    setTimeout(
      () =>
        emit('onShellOutput', {
          tabId,
          data: 'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\r\n\r\nLast login: Sat Dec 20 22:41:07 2026 from 10.0.0.4\r\n\u001b[1;32mroot@box\u001b[0m:\u001b[1;34m~\u001b[0m# ',
        }),
      300,
    )
    return true
  },
  async writeShell(tabId, data) {
    const cmd = data.replace(/\n$/, '')
    const out =
      cmd === 'df -h'
        ? 'Filesystem      Size  Used Avail Use% Mounted on\r\n/dev/vda1        80G   32G   45G  41% /\r\ntmpfs           3.9G     0  3.9G   0% /dev/shm\r\n'
        : cmd
          ? ''
          : ''
    setTimeout(() => emit('onShellOutput', { tabId, data: `${cmd}\r\n${out}\u001b[1;32mroot@box\u001b[0m:\u001b[1;34m~\u001b[0m# ` }), 120)
    return true
  },
  async resizeShell() {
    return true
  },
  async closeShell() {
    return true
  },
  async startPortForward(_s, remotePort) {
    return 40000 + remotePort
  },
  async stopPortForward() {
    return true
  },
  addListener(eventName: string, listener: Listener) {
    listeners[eventName]?.add(listener)
    return { remove: () => listeners[eventName]?.delete(listener) }
  },
} as LockinSshNativeModule

export default mock
