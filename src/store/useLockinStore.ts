import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { instaboxApi, type InstaboxMachine } from '../services/instaboxApi'
import { parseSshHostUrl, sshClient } from '../services/sshClient'
import type { AccentKey, TerminalThemeKey, ThemePreference } from '../theme/tokens'

const RECENT_HOSTS_KEY = '@lockin/recent_hosts_v1'
const INSTABOX_TOKEN_KEY = '@lockin/instabox_token_v1'
const PREFS_KEY = '@lockin/prefs_v2'
const LEGACY_THEME_KEY = '@lockin/theme_v1'

export type TabKey = 'files' | 'terminal' | 'monitor' | 'settings'
export type MachineAction = 'resume' | 'start' | 'suspend' | 'stop' | 'restart'
export type Tone = 'neutral' | 'positive' | 'negative' | 'progress'
export type FileSort = 'name' | 'size' | 'modified'
export type FileView = 'list' | 'grid'

export interface RecentHost {
  id: string
  host: string
  username: string
  port: number
  lastConnectedAt: number
  label?: string
  pinned?: boolean
}

export interface ActiveSession {
  sessionId: string
  host: string
  port: number
  username: string
  homeDir: string
  latencyMs: number
  connectedAt: number
}

export interface TransferItem {
  id: string
  fileName: string
  localUri: string
  destDir: string
  totalBytes: number
  bytesSent: number
  percent: number
  speedBytesPerSec: number
  status: 'queued' | 'uploading' | 'complete' | 'error' | 'cancelled'
  error?: string
}

export interface ActivityEvent {
  id: string
  at: number
  text: string
  tone: Tone
}

export interface StatusNotice {
  text: string
  tone: Tone
}

export interface Snippet {
  id: string
  label: string
  command: string
}

export interface Prefs {
  theme: ThemePreference
  accent: AccentKey
  terminalTheme: TerminalThemeKey
  /** Liquid Glass on controls, sheets and the tab bar */
  glass: 'off' | 'frosted' | 'clear'
  /** Ask for Face ID, Touch ID or the passcode when the app opens */
  appLock: boolean
  /** Reconnect when the link drops, for example after the phone was locked */
  autoReconnect: boolean
  /** Keep the screen on while connected */
  keepAwake: boolean
  haptics: boolean
  terminalFontSize: number
  streamPort: number
  fileView: FileView
  fileSort: FileSort
  showHidden: boolean
  /** Bookmarked remote paths, keyed by `user@host:port` */
  bookmarks: Record<string, string[]>
  snippets: Snippet[]
}

const DEFAULT_SNIPPETS: Snippet[] = [
  { id: 's-df', label: 'Disk usage', command: 'df -h' },
  { id: 's-mem', label: 'Memory', command: 'free -h' },
  { id: 's-top', label: 'Top processes', command: 'ps aux --sort=-%cpu | head -n 12' },
  { id: 's-ports', label: 'Listening ports', command: 'ss -tulpn' },
  { id: 's-logs', label: 'System log', command: 'journalctl -n 50 --no-pager' },
]

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  accent: 'amber',
  terminalTheme: 'graphite',
  glass: 'frosted',
  appLock: false,
  autoReconnect: true,
  keepAwake: false,
  haptics: true,
  terminalFontSize: 13,
  streamPort: 6080,
  fileView: 'list',
  fileSort: 'name',
  showHidden: false,
  bookmarks: {},
  snippets: DEFAULT_SNIPPETS,
}

export function hostKey(s: { username: string; host: string; port: number }) {
  return `${s.username}@${s.host}:${s.port}`
}

interface LockinStore {
  hydrated: boolean
  prefs: Prefs
  activeTab: TabKey

  recentHosts: RecentHost[]
  session: ActiveSession | null
  connecting: boolean
  connectError: string | null
  reconnecting: boolean
  /** App lock is showing. Sheets hide while it is. */
  locked: boolean

  instaboxToken: string
  instaboxUserEmail: string | null
  instaboxMachines: InstaboxMachine[]
  instaboxLoading: boolean
  instaboxBusyId: string | null
  instaboxError: string | null

  /** Transient message in the status strip */
  notice: StatusNotice | null
  /** Persistent-for-session activity log shown in the Activity sheet */
  events: ActivityEvent[]
  activityOpen: boolean

  /** Screen stream tunnel (lives here so it survives tab switches) */
  streamLocalPort: number | null

  /** Pending request from other screens for the terminal to run a command */
  terminalRequest: { id: number; command: string } | null

  transfers: TransferItem[]

  hydrate: () => Promise<void>
  setPrefs: (patch: Partial<Prefs>) => void
  setActiveTab: (tab: TabKey) => void
  setActivityOpen: (open: boolean) => void
  setStreamLocalPort: (port: number | null) => void
  runInTerminal: (command: string) => void
  consumeTerminalRequest: () => void

  toggleBookmark: (path: string) => void
  addSnippet: (label: string, command: string) => void
  removeSnippet: (id: string) => void

  saveInstaboxToken: (token: string) => Promise<boolean>
  clearInstaboxToken: () => Promise<void>
  refreshInstaboxMachines: () => Promise<void>
  controlInstaboxMachine: (machine: InstaboxMachine, action: MachineAction) => Promise<boolean>
  wakeAndConnectMachine: (machine: InstaboxMachine) => Promise<boolean>

  connectHost: (rawUrl: string, port: number, saveToHistory: boolean) => Promise<boolean>
  disconnect: () => Promise<void>
  refreshLatency: () => Promise<void>
  /** Opens a new link to the current server, or ends the session if it is gone */
  reconnect: () => Promise<void>
  setLocked: (locked: boolean) => void
  removeRecentHost: (id: string) => Promise<void>
  togglePinHost: (id: string) => Promise<void>
  renameHost: (id: string, label: string) => Promise<void>
  clearRecentHosts: () => Promise<void>

  enqueueUploads: (files: Array<{ name: string; uri: string; size: number }>, destDir: string) => Promise<void>
  updateUploadProgress: (
    transferId: string,
    bytesSent: number,
    totalBytes: number,
    percent: number,
    speedBytesPerSec: number,
  ) => void
  cancelTransfer: (transferId: string) => Promise<void>
  cancelAllTransfers: () => Promise<void>
  clearFinishedTransfers: () => void

  /** Show a short message in the status strip and log it */
  notify: (text: string, tone?: Tone, durationMs?: number) => void
  /** Show a sticky progress message (cleared with `clearNotice`) */
  setProgressNotice: (text: string) => void
  clearNotice: () => void
  clearEvents: () => void
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null
let prefsTimer: ReturnType<typeof setTimeout> | null = null
let eventSeq = 0

function persistHosts(hosts: RecentHost[]) {
  return AsyncStorage.setItem(RECENT_HOSTS_KEY, JSON.stringify(hosts)).catch(() => {})
}

function sortHosts(hosts: RecentHost[]) {
  return [...hosts].sort(
    (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.lastConnectedAt - a.lastConnectedAt,
  )
}

export const useLockinStore = create<LockinStore>((set, get) => {
  const log = (text: string, tone: Tone = 'neutral') => {
    eventSeq += 1
    const ev: ActivityEvent = { id: `ev-${Date.now()}-${eventSeq}`, at: Date.now(), text, tone }
    set((s) => ({ events: [ev, ...s.events].slice(0, 80) }))
  }

  return {
    hydrated: false,
    prefs: DEFAULT_PREFS,
    activeTab: 'files',

    recentHosts: [],
    session: null,
    connecting: false,
    connectError: null,
    reconnecting: false,
    locked: false,

    instaboxToken: '',
    instaboxUserEmail: null,
    instaboxMachines: [],
    instaboxLoading: false,
    instaboxBusyId: null,
    instaboxError: null,

    notice: null,
    events: [],
    activityOpen: false,
    streamLocalPort: null,
    terminalRequest: null,

    transfers: [],

    hydrate: async () => {
      try {
        const [rawPrefs, rawHosts, rawToken, legacyTheme] = await Promise.all([
          AsyncStorage.getItem(PREFS_KEY),
          AsyncStorage.getItem(RECENT_HOSTS_KEY),
          AsyncStorage.getItem(INSTABOX_TOKEN_KEY),
          AsyncStorage.getItem(LEGACY_THEME_KEY),
        ])
        let prefs: Prefs = { ...DEFAULT_PREFS }
        if (rawPrefs) {
          const parsed = JSON.parse(rawPrefs) as Partial<Prefs>
          prefs = { ...prefs, ...parsed }
        } else if (legacyTheme === 'dark' || legacyTheme === 'light') {
          prefs.theme = legacyTheme
        }
        let recentHosts: RecentHost[] = []
        if (rawHosts) {
          const parsed = JSON.parse(rawHosts) as RecentHost[]
          if (Array.isArray(parsed)) recentHosts = sortHosts(parsed)
        }
        const instaboxToken = rawToken?.trim() || ''
        set({ hydrated: true, prefs, recentHosts, instaboxToken, locked: prefs.appLock })
        if (instaboxToken) void get().refreshInstaboxMachines()
      } catch {
        set({ hydrated: true })
      }
    },

    setPrefs: (patch) => {
      set((s) => ({ prefs: { ...s.prefs, ...patch } }))
      if (prefsTimer) clearTimeout(prefsTimer)
      prefsTimer = setTimeout(() => {
        void AsyncStorage.setItem(PREFS_KEY, JSON.stringify(get().prefs)).catch(() => {})
      }, 250)
    },

    setActiveTab: (activeTab) => set({ activeTab }),
    setActivityOpen: (activityOpen) => set({ activityOpen }),
    setStreamLocalPort: (streamLocalPort) => set({ streamLocalPort }),
    runInTerminal: (command) =>
      set((s) => ({ terminalRequest: { id: (s.terminalRequest?.id ?? 0) + 1, command }, activeTab: 'terminal' })),
    consumeTerminalRequest: () => set({ terminalRequest: null }),

    toggleBookmark: (path) => {
      const session = get().session
      if (!session) return
      const key = hostKey(session)
      const current = get().prefs.bookmarks[key] ?? []
      const next = current.includes(path) ? current.filter((p) => p !== path) : [...current, path]
      get().setPrefs({ bookmarks: { ...get().prefs.bookmarks, [key]: next } })
    },

    addSnippet: (label, command) => {
      const snippet: Snippet = { id: `s-${Date.now()}`, label: label.trim() || command.trim(), command: command.trim() }
      if (!snippet.command) return
      get().setPrefs({ snippets: [...get().prefs.snippets, snippet] })
    },

    removeSnippet: (id) => {
      get().setPrefs({ snippets: get().prefs.snippets.filter((s) => s.id !== id) })
    },

    saveInstaboxToken: async (token) => {
      const clean = token.trim()
      if (!clean) return false
      set({ instaboxLoading: true, instaboxError: null })
      try {
        const me = await instaboxApi.verifyToken(clean)
        const machines = await instaboxApi.listMachines(clean)
        await AsyncStorage.setItem(INSTABOX_TOKEN_KEY, clean)
        set({
          instaboxToken: clean,
          instaboxUserEmail: me.email || me.name || 'Linked',
          instaboxMachines: machines,
          instaboxLoading: false,
          instaboxError: null,
        })
        get().notify('InstaBox linked', 'positive')
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid InstaBox key or token'
        set({ instaboxLoading: false, instaboxError: msg })
        return false
      }
    },

    clearInstaboxToken: async () => {
      await AsyncStorage.removeItem(INSTABOX_TOKEN_KEY).catch(() => {})
      set({ instaboxToken: '', instaboxUserEmail: null, instaboxMachines: [], instaboxError: null })
      log('InstaBox unlinked')
    },

    refreshInstaboxMachines: async () => {
      const token = get().instaboxToken
      if (!token) return
      set({ instaboxLoading: true, instaboxError: null })
      try {
        const machines = await instaboxApi.listMachines(token)
        set({ instaboxMachines: machines, instaboxLoading: false })
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to fetch InstaBox machines'
        set({ instaboxLoading: false, instaboxError: msg })
      }
    },

    controlInstaboxMachine: async (machine, action) => {
      const token = get().instaboxToken
      if (!token) return false
      set({ instaboxBusyId: machine.id, instaboxError: null })

      const verbs: Record<MachineAction, string> = {
        resume: 'Resuming',
        start: 'Starting',
        suspend: 'Pausing',
        stop: 'Stopping',
        restart: 'Restarting',
      }
      get().setProgressNotice(`${verbs[action]} ${machine.name}`)

      try {
        const onPhase = (phase: string) => get().setProgressNotice(`${machine.name} · ${phase}`)
        if (action === 'restart') await instaboxApi.restartMachine(token, machine, onPhase)
        else if (action === 'resume') await instaboxApi.wakeOrResumeMachine(token, machine, onPhase)
        else await instaboxApi.runLifecycleAction(token, machine.id, action, onPhase)

        await get().refreshInstaboxMachines()

        const active = get().session
        if (
          (action === 'suspend' || action === 'stop') &&
          active &&
          (active.host === machine.hostname || active.host.includes(machine.name))
        ) {
          await get().disconnect()
        }

        set({ instaboxBusyId: null })
        get().notify(
          action === 'suspend'
            ? `${machine.name} paused`
            : action === 'stop'
              ? `${machine.name} stopped`
              : `${machine.name} is running`,
          'positive',
        )
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Could not ${action} ${machine.name}`
        set({ instaboxBusyId: null, instaboxError: msg })
        get().notify(msg, 'negative', 4000)
        return false
      }
    },

    wakeAndConnectMachine: async (machine) => {
      const token = get().instaboxToken
      if (token && machine.state !== 'running') {
        const ok = await get().controlInstaboxMachine(machine, 'resume')
        if (!ok) return false
      }
      const targetHost = machine.hostname || machine.sshHost || `${machine.name}.instabox.sh`
      return get().connectHost(`ssh root@${targetHost}`, 22, true)
    },

    connectHost: async (rawUrl, port, saveToHistory) => {
      set({ connecting: true, connectError: null })
      try {
        const parsed = parseSshHostUrl(rawUrl, port)
        get().setProgressNotice(`Connecting to ${parsed.host || 'host'}`)

        const { instaboxToken, instaboxMachines } = get()
        if (instaboxToken && parsed.host) {
          const matched = instaboxMachines.find(
            (m) =>
              (m.hostname && m.hostname.toLowerCase() === parsed.host.toLowerCase()) ||
              parsed.host.toLowerCase().startsWith(`${m.name.toLowerCase()}.`),
          )
          if (matched && matched.state !== 'running') {
            get().setProgressNotice(`Waking ${matched.name}`)
            await instaboxApi.wakeOrResumeMachine(instaboxToken, matched, (phase) => {
              get().setProgressNotice(`Waking ${matched.name} · ${phase}`)
            })
            void get().refreshInstaboxMachines()
          }
        }

        const result = await sshClient.connectPasswordless(rawUrl, parsed.port)

        if (saveToHistory) {
          const id = hostKey(result)
          const prev = get().recentHosts.find((h) => h.id === id)
          const others = get().recentHosts.filter((h) => h.id !== id)
          const nextHosts = sortHosts([
            {
              id,
              host: result.host,
              username: result.username,
              port: result.port,
              lastConnectedAt: Date.now(),
              label: prev?.label,
              pinned: prev?.pinned,
            },
            ...others,
          ]).slice(0, 12)
          set({ recentHosts: nextHosts })
          await persistHosts(nextHosts)
        }

        set({
          session: { ...result, connectedAt: Date.now() },
          connecting: false,
          connectError: null,
          activeTab: 'files',
          transfers: [],
          streamLocalPort: null,
        })
        get().notify(`Connected to ${result.host}`, 'positive')
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to connect to SSH host'
        set({ connecting: false, connectError: msg })
        get().clearNotice()
        log(`Connection failed: ${msg}`, 'negative')
        return false
      }
    },

    disconnect: async () => {
      const session = get().session
      if (session) {
        const fwd = get().streamLocalPort
        if (fwd) await sshClient.stopPortForward(session.sessionId, fwd).catch(() => {})
        await sshClient.disconnect(session.sessionId).catch(() => {})
        log(`Disconnected from ${session.host}`)
      }
      set({
        session: null,
        streamLocalPort: null,
        transfers: [],
        activeTab: 'files',
        activityOpen: false,
        terminalRequest: null,
      })
      get().clearNotice()
    },

    refreshLatency: async () => {
      const session = get().session
      if (!session || get().reconnecting) return
      try {
        const latencyMs = await sshClient.ping(session.sessionId)
        set((s) => (s.session ? { session: { ...s.session, latencyMs } } : {}))
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        const lost = /SESSION_(DISCONNECTED|NOT_FOUND)/.test(msg)
        if (lost && get().session?.sessionId === session.sessionId) await get().reconnect()
      }
    },

    reconnect: async () => {
      const old = get().session
      if (!old || get().reconnecting) return
      const still = () => get().session?.sessionId === old.sessionId
      set({ reconnecting: true, streamLocalPort: null })
      await sshClient.disconnect(old.sessionId).catch(() => {})
      let failure = 'The connection was lost'
      try {
        if (get().prefs.autoReconnect) {
          for (let attempt = 1; attempt <= 3 && still(); attempt += 1) {
            get().setProgressNotice('Reconnecting')
            try {
              const next = await sshClient.connectPasswordless(`${old.username}@${old.host}`, old.port)
              if (!still()) {
                await sshClient.disconnect(next.sessionId).catch(() => {})
                return
              }
              set({ session: { ...next, connectedAt: Date.now() } })
              get().notify('Reconnected', 'positive')
              return
            } catch (err) {
              if (err instanceof Error) failure = err.message
              if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 1500))
            }
          }
        }
        if (still()) {
          await get().disconnect()
          set({ connectError: failure })
          log(failure, 'negative')
        }
      } finally {
        set({ reconnecting: false })
      }
    },

    setLocked: (locked) => set({ locked }),

    removeRecentHost: async (id) => {
      const next = get().recentHosts.filter((h) => h.id !== id)
      set({ recentHosts: next })
      await persistHosts(next)
    },

    togglePinHost: async (id) => {
      const next = sortHosts(get().recentHosts.map((h) => (h.id === id ? { ...h, pinned: !h.pinned } : h)))
      set({ recentHosts: next })
      await persistHosts(next)
    },

    renameHost: async (id, label) => {
      const next = get().recentHosts.map((h) => (h.id === id ? { ...h, label: label.trim() || undefined } : h))
      set({ recentHosts: next })
      await persistHosts(next)
    },

    clearRecentHosts: async () => {
      set({ recentHosts: [] })
      await AsyncStorage.removeItem(RECENT_HOSTS_KEY).catch(() => {})
    },

    enqueueUploads: async (files, destDir) => {
      const session = get().session
      if (!session || files.length === 0) return

      const newItems: TransferItem[] = files.map((f, idx) => ({
        id: `tx-${Date.now()}-${idx}`,
        fileName: f.name,
        localUri: f.uri,
        destDir,
        totalBytes: Math.max(1, f.size || 1),
        bytesSent: 0,
        percent: 0,
        speedBytesPerSec: 0,
        status: 'queued',
      }))

      set((s) => ({ transfers: [...newItems, ...s.transfers].slice(0, 40) }))
      log(`Queued ${newItems.length} ${newItems.length === 1 ? 'upload' : 'uploads'} to ${destDir}`)

      let done = 0
      let failed = 0
      for (const item of newItems) {
        const current = get().transfers.find((t) => t.id === item.id)
        if (!current || current.status === 'cancelled') continue

        set((s) => ({
          transfers: s.transfers.map((t) => (t.id === item.id ? { ...t, status: 'uploading' } : t)),
        }))

        try {
          await sshClient.uploadFile(
            session.sessionId,
            item.id,
            item.localUri,
            item.destDir,
            item.fileName,
            item.totalBytes,
          )
          done += 1
          set((s) => ({
            transfers: s.transfers.map((t) =>
              t.id === item.id ? { ...t, status: 'complete', percent: 100, bytesSent: t.totalBytes } : t,
            ),
          }))
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Upload failed'
          const cancelled = msg.includes('UPLOAD_CANCELLED')
          if (!cancelled) failed += 1
          set((s) => ({
            transfers: s.transfers.map((t) =>
              t.id === item.id
                ? { ...t, status: cancelled ? 'cancelled' : 'error', error: cancelled ? undefined : msg }
                : t,
            ),
          }))
        }
      }

      const stillActive = get().transfers.some((t) => t.status === 'uploading' || t.status === 'queued')
      if (!stillActive) {
        if (failed > 0) get().notify(`${failed} of ${newItems.length} uploads failed`, 'negative', 3600)
        else if (done > 0) get().notify(`Uploaded ${done} ${done === 1 ? 'file' : 'files'}`, 'positive')
        else get().clearNotice()
      }
    },

    updateUploadProgress: (transferId, bytesSent, totalBytes, percent, speedBytesPerSec) => {
      set((s) => ({
        transfers: s.transfers.map((t) =>
          t.id === transferId ? { ...t, bytesSent, totalBytes: Math.max(1, totalBytes), percent, speedBytesPerSec } : t,
        ),
      }))
    },

    cancelTransfer: async (transferId) => {
      await sshClient.cancelUpload(transferId)
      set((s) => ({
        transfers: s.transfers.map((t) =>
          t.id === transferId && (t.status === 'uploading' || t.status === 'queued') ? { ...t, status: 'cancelled' } : t,
        ),
      }))
    },

    cancelAllTransfers: async () => {
      const active = get().transfers.filter((t) => t.status === 'uploading' || t.status === 'queued')
      for (const item of active) await sshClient.cancelUpload(item.id)
      set((s) => ({
        transfers: s.transfers.map((t) =>
          t.status === 'uploading' || t.status === 'queued' ? { ...t, status: 'cancelled' } : t,
        ),
      }))
      if (active.length) log(`Cancelled ${active.length} ${active.length === 1 ? 'upload' : 'uploads'}`)
    },

    clearFinishedTransfers: () => {
      set((s) => ({ transfers: s.transfers.filter((t) => t.status === 'uploading' || t.status === 'queued') }))
    },

    notify: (text, tone = 'neutral', durationMs = 2400) => {
      if (noticeTimer) clearTimeout(noticeTimer)
      set({ notice: { text, tone } })
      log(text, tone)
      noticeTimer = setTimeout(() => set({ notice: null }), durationMs)
    },

    setProgressNotice: (text) => {
      if (noticeTimer) clearTimeout(noticeTimer)
      set({ notice: { text, tone: 'progress' } })
    },

    clearNotice: () => {
      if (noticeTimer) clearTimeout(noticeTimer)
      set({ notice: null })
    },

    clearEvents: () => set({ events: [] }),
  }
})
