import LockinSsh, {
  type NativeConnectResult,
  type NativeFileEntry,
  type ShellOutputEvent,
  type UploadProgressEvent,
} from '../../modules/lockin-ssh'

export interface ParsedSshTarget {
  rawInput: string
  host: string
  username: string
  port: number
}

export interface TelemetrySnapshot {
  cpuPercent: number
  cpuCores: number
  loadAvg: string
  ramUsedGb: number
  ramTotalGb: number
  ramPercent: number
  diskUsedPercent: number
  diskSummary: string
  rxBytes: number
  txBytes: number
  timestampMs: number
  netLabel: string
  uptime: string
}

export interface SpeedTestResult {
  downloadMbps: number
  pingMs: number
  testedAt: number
}

export interface RunningAppProcess {
  pid: number
  command: string
  ports: number[]
  cpuPercent: number
  ramMb: number
  status: 'Running'
}

/**
 * Parses passwordless SSH URLs like:
 * - "ssh root@instabox.sh"
 * - "ssh -p 2222 root@instabox.sh"
 * - "root@instabox.sh"
 * - "root@instabox.sh:2222"
 * - "instabox.sh"
 */
export function parseSshHostUrl(input: string, fallbackPort = 22): ParsedSshTarget {
  let clean = input.trim()
  let port = fallbackPort

  if (clean.toLowerCase().startsWith('ssh ')) {
    clean = clean.slice(4).trim()
  }

  const portFlagMatch = clean.match(/(?:^|\s)-p\s+(\d+)(?:\s|$)/)
  if (portFlagMatch) {
    port = Number(portFlagMatch[1]) || fallbackPort
    clean = clean.replace(portFlagMatch[0], ' ').trim()
  }

  clean = clean.replace(/^ssh:\/\//i, '').trim()

  // Strip any extra flags
  const tokens = clean.split(/\s+/).filter((t) => !t.startsWith('-'))
  const target = tokens[0] || ''

  let username = 'root'
  let hostPart = target

  if (target.includes('@')) {
    const [u, h] = target.split('@')
    username = u.trim() || 'root'
    hostPart = (h || '').trim()
  }

  if (hostPart.includes(':')) {
    const [h, p] = hostPart.split(':')
    hostPart = h.trim()
    const parsedPort = Number(p)
    if (parsedPort > 0 && parsedPort <= 65535) {
      port = parsedPort
    }
  }

  return {
    rawInput: input.trim(),
    host: hostPart,
    username,
    port,
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / 1024 ** idx
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

export function formatRelativeTime(ms: number): string {
  if (!ms) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (diffSec < 60) return 'just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  const days = Math.floor(diffSec / 86400)
  if (days === 1) return 'Yesterday'
  return `${days}d ago`
}

function requireNative() {
  if (!LockinSsh) {
    throw new Error(
      'Native LockinSsh module is not loaded. Use the installed app, not the browser preview.',
    )
  }
  return LockinSsh
}

export const sshClient = {
  isNativeAvailable(): boolean {
    return Boolean(LockinSsh)
  },

  async connectPasswordless(input: string, portOverride?: number): Promise<NativeConnectResult> {
    const parsed = parseSshHostUrl(input, portOverride || 22)
    if (!parsed.host) {
      throw new Error('Enter a valid SSH host URL (for example: ssh root@instabox.sh).')
    }
    return requireNative().connectPasswordless(parsed.host, parsed.port, parsed.username)
  },

  async disconnect(sessionId: string): Promise<void> {
    if (!LockinSsh) return
    await LockinSsh.disconnect(sessionId)
  },

  async ping(sessionId: string): Promise<number> {
    return requireNative().ping(sessionId)
  },

  async listDirectory(sessionId: string, remotePath: string): Promise<{ path: string; entries: NativeFileEntry[] }> {
    return requireNative().listDirectory(sessionId, remotePath)
  },

  async readFile(sessionId: string, remotePath: string): Promise<string> {
    return requireNative().readFile(sessionId, remotePath)
  },

  async writeFile(sessionId: string, remotePath: string, content: string): Promise<void> {
    await requireNative().writeFile(sessionId, remotePath, content)
  },

  async mkdir(sessionId: string, parentPath: string, name: string): Promise<string> {
    return requireNative().mkdir(sessionId, parentPath, name)
  },

  async touch(sessionId: string, parentPath: string, name: string): Promise<string> {
    return requireNative().touch(sessionId, parentPath, name)
  },

  async rename(sessionId: string, oldPath: string, newPath: string): Promise<void> {
    await requireNative().rename(sessionId, oldPath, newPath)
  },

  async deletePath(sessionId: string, remotePath: string): Promise<void> {
    await requireNative().deletePath(sessionId, remotePath)
  },

  async uploadFile(
    sessionId: string,
    transferId: string,
    localUri: string,
    destDir: string,
    fileName: string,
    totalBytes: number,
  ): Promise<string> {
    return requireNative().uploadFile(sessionId, transferId, localUri, destDir, fileName, totalBytes)
  },

  async cancelUpload(transferId: string): Promise<void> {
    if (!LockinSsh) return
    await LockinSsh.cancelUpload(transferId)
  },

  async downloadFile(sessionId: string, remotePath: string): Promise<string> {
    return requireNative().downloadFile(sessionId, remotePath)
  },

  async openShell(sessionId: string, tabId: string, cols = 80, rows = 28): Promise<void> {
    await requireNative().openShell(sessionId, tabId, cols, rows)
  },

  async writeShell(tabId: string, data: string): Promise<void> {
    await requireNative().writeShell(tabId, data)
  },

  async resizeShell(tabId: string, cols: number, rows: number): Promise<void> {
    if (!LockinSsh) return
    await LockinSsh.resizeShell(tabId, cols, rows)
  },

  async closeShell(tabId: string): Promise<void> {
    if (!LockinSsh) return
    await LockinSsh.closeShell(tabId)
  },

  async startPortForward(sessionId: string, remotePort: number): Promise<number> {
    return requireNative().startPortForward(sessionId, remotePort)
  },

  async stopPortForward(sessionId: string, localPort: number): Promise<void> {
    if (!LockinSsh) return
    await LockinSsh.stopPortForward(sessionId, localPort)
  },

  async killProcess(sessionId: string, pid: number): Promise<void> {
    await requireNative().execCommand(sessionId, `kill -15 ${pid} 2>/dev/null || kill -9 ${pid}`)
  },

  async fetchTelemetry(sessionId: string): Promise<TelemetrySnapshot> {
    const cmd = [
      `CPU=$(top -bn1 2>/dev/null | awk '/Cpu\\(s\\)/{print 100 - $8; exit}')`,
      `CORES=$(nproc 2>/dev/null || echo 1)`,
      `LOAD=$(awk '{print $1" "$2" "$3}' /proc/loadavg 2>/dev/null)`,
      `MEM=$(free -m 2>/dev/null | awk '/Mem:/{print $3" "$2}')`,
      `DISK=$(df -h / 2>/dev/null | awk 'NR==2{print $5" "$3"/"$2}')`,
      `UP=$(uptime -p 2>/dev/null | sed 's/^up //')`,
      `NET=$(awk 'NR>2 && $1 !~ /^lo:/ {rx+=$2; tx+=$10} END {printf "%.0f %.0f", rx, tx}' /proc/net/dev 2>/dev/null)`,
      `echo "CPU=$CPU"`,
      `echo "CORES=$CORES"`,
      `echo "LOAD=$LOAD"`,
      `echo "MEM=$MEM"`,
      `echo "DISK=$DISK"`,
      `echo "UP=$UP"`,
      `echo "NET=$NET"`,
    ].join('; ')

    const res = await requireNative().execCommand(sessionId, cmd)
    const lines = Object.fromEntries(
      res.stdout
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.includes('='))
        .map((l) => {
          const i = l.indexOf('=')
          return [l.slice(0, i), l.slice(i + 1)]
        }),
    )

    const cpuPercent = Math.max(0, Math.min(100, Math.round(Number(lines.CPU) || 0)))
    const cpuCores = Math.max(1, Number(lines.CORES) || 1)
    const loadAvg = (lines.LOAD || '0.00 0.00 0.00').trim()
    const [usedMbStr, totalMbStr] = (lines.MEM || '0 1024').split(/\s+/)
    const usedMb = Number(usedMbStr) || 0
    const totalMb = Math.max(1, Number(totalMbStr) || 1024)
    const ramUsedGb = Number((usedMb / 1024).toFixed(1))
    const ramTotalGb = Number((totalMb / 1024).toFixed(1))
    const ramPercent = Math.round((usedMb / totalMb) * 100)

    const [diskPctRaw, diskSummaryRaw] = (lines.DISK || '0% 0/0').split(/\s+/)
    const diskUsedPercent = parseInt(diskPctRaw || '0', 10) || 0

    const [rxStr, txStr] = (lines.NET || '0 0').split(/\s+/)
    const rxBytes = Number(rxStr) || 0
    const txBytes = Number(txStr) || 0

    return {
      cpuPercent,
      cpuCores,
      loadAvg,
      ramUsedGb,
      ramTotalGb,
      ramPercent,
      diskUsedPercent,
      diskSummary: diskSummaryRaw || '0 / 0',
      rxBytes,
      txBytes,
      timestampMs: Date.now(),
      netLabel: `${formatBytes(rxBytes + txBytes)} total`,
      uptime: lines.UP || 'active',
    }
  },

  async runSpeedTest(sessionId: string): Promise<SpeedTestResult> {
    const cmd =
      `curl -o /dev/null -sS --max-time 12 -w "%{speed_download} %{time_connect}" "https://speed.cloudflare.com/__down?bytes=5000000" 2>/dev/null ` +
      `|| curl -o /dev/null -sS --max-time 12 -w "%{speed_download} %{time_connect}" "https://github.com/favicon.ico" 2>/dev/null`
    const res = await requireNative().execCommand(sessionId, cmd)
    const [speedBytesStr, connectSecStr] = res.stdout.trim().split(/\s+/)
    const bytesPerSec = Number(speedBytesStr) || 0
    const connectSec = Number(connectSecStr) || 0
    return {
      downloadMbps: Number(((bytesPerSec * 8) / 1_000_000).toFixed(1)),
      pingMs: Math.max(1, Math.round(connectSec * 1000)),
      testedAt: Date.now(),
    }
  },

  /**
   * Lists running user apps and listening TCP/UDP ports via ss & ps.
   * Explicitly excludes Docker daemons/containers per user spec.
   */
  async fetchRunningApps(sessionId: string): Promise<RunningAppProcess[]> {
    const cmd = [
      `ss -tulpn 2>/dev/null | awk 'NR>1 {print "PORT|"$5"|"$7}'`,
      `ps -eo pid,pcpu,rss,args --sort=-pcpu 2>/dev/null | head -n 30 | awk 'NR>1 {pid=$1; cpu=$2; rss=$3; $1=$2=$3=""; sub(/^[ \\t]+/, ""); print "PROC|"pid"|"cpu"|"rss"|"$0}'`,
    ].join('; ')

    const res = await requireNative().execCommand(sessionId, cmd)
    const portByPid = new Map<number, Set<number>>()
    const processes: RunningAppProcess[] = []

    for (const rawLine of res.stdout.split('\n')) {
      const line = rawLine.trim()
      if (line.startsWith('PORT|')) {
        const [, addr, procInfo] = line.split('|')
        const portMatch = addr?.match(/:(\d+)$/)
        const pidMatch = procInfo?.match(/pid=(\d+)/)
        if (portMatch && pidMatch) {
          const port = Number(portMatch[1])
          const pid = Number(pidMatch[1])
          if (!portByPid.has(pid)) portByPid.set(pid, new Set())
          portByPid.get(pid)!.add(port)
        }
      } else if (line.startsWith('PROC|')) {
        const parts = line.split('|')
        const pid = Number(parts[1])
        const cpuPercent = Number(parts[2]) || 0
        const rssKb = Number(parts[3]) || 0
        const command = parts.slice(4).join('|').trim()
        if (!pid || !command) continue
        if (/docker|containerd|\[.*\]|^ps -eo|^ss -tulpn|^sh -c/i.test(command)) continue

        const ports = Array.from(portByPid.get(pid) || []).sort((a, b) => a - b)
        if (ports.length > 0 || cpuPercent >= 0.1 || rssKb >= 8192) {
          processes.push({
            pid,
            command: command.length > 48 ? `${command.slice(0, 48)}...` : command,
            ports,
            cpuPercent: Number(cpuPercent.toFixed(1)),
            ramMb: Math.max(1, Math.round(rssKb / 1024)),
            status: 'Running',
          })
        }
      }
    }

    // Prioritize processes with open ports first
    return processes
      .sort((a, b) => (b.ports.length > 0 ? 1 : 0) - (a.ports.length > 0 ? 1 : 0) || b.cpuPercent - a.cpuPercent)
      .slice(0, 15)
  },

  onShellOutput(listener: (event: ShellOutputEvent) => void) {
    if (!LockinSsh) return { remove: () => {} }
    return LockinSsh.addListener('onShellOutput', listener)
  },

  onUploadProgress(listener: (event: UploadProgressEvent) => void) {
    if (!LockinSsh) return { remove: () => {} }
    return LockinSsh.addListener('onUploadProgress', listener)
  },
}
