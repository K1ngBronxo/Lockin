import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { DARK_PALETTE, LIGHT_PALETTE, type ThemeMode, type ThemePalette } from '../theme/tokens'
import { parseSshHostUrl, sshClient } from '../services/sshClient'

const RECENT_HOSTS_KEY = '@lockin/recent_hosts_v1'
const THEME_KEY = '@lockin/theme_v1'

export type TabKey = 'files' | 'terminal' | 'live' | 'settings'
export type IslandState = 'idle' | 'compact' | 'split' | 'expanded'

export interface RecentHost {
  id: string
  host: string
  username: string
  port: number
  lastConnectedAt: number
}

export interface ActiveSession {
  sessionId: string
  host: string
  port: number
  username: string
  homeDir: string
  latencyMs: number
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

interface LockinStore {
  hydrated: boolean
  theme: ThemeMode
  palette: ThemePalette
  activeTab: TabKey

  recentHosts: RecentHost[]
  session: ActiveSession | null
  connecting: boolean
  connectError: string | null

  islandState: IslandState
  islandBannerText: string | null
  notchMode: 'a07-notch' | 'below-notch'
  streamActive: boolean
  streamPort: number
  terminalFontSize: number

  transfers: TransferItem[]
  transfersPaused: boolean

  hydrate: () => Promise<void>
  setTheme: (mode: ThemeMode) => Promise<void>
  toggleTheme: () => Promise<void>
  setActiveTab: (tab: TabKey) => void
  setIslandState: (state: IslandState) => void
  setNotchMode: (mode: 'a07-notch' | 'below-notch') => void
  setStreamActive: (active: boolean) => void
  setStreamPort: (port: number) => void
  setTerminalFontSize: (size: number) => void

  connectHost: (rawUrl: string, port: number, saveToHistory: boolean) => Promise<boolean>
  disconnect: () => Promise<void>
  refreshLatency: () => Promise<void>
  removeRecentHost: (id: string) => Promise<void>
  clearRecentHosts: () => Promise<void>

  enqueueUploads: (
    files: Array<{ name: string; uri: string; size: number }>,
    destDir: string,
  ) => Promise<void>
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
  flashIslandMessage: (message: string, durationMs?: number) => void
}

let bannerTimer: ReturnType<typeof setTimeout> | null = null

export const useLockinStore = create<LockinStore>((set, get) => ({
  hydrated: false,
  theme: 'light',
  palette: LIGHT_PALETTE,
  activeTab: 'files',

  recentHosts: [],
  session: null,
  connecting: false,
  connectError: null,

  islandState: 'idle',
  islandBannerText: null,
  notchMode: 'a07-notch',
  streamActive: false,
  streamPort: 6080,
  terminalFontSize: 12,

  transfers: [],
  transfersPaused: false,

  hydrate: async () => {
    try {
      const [rawTheme, rawHosts] = await Promise.all([
        AsyncStorage.getItem(THEME_KEY),
        AsyncStorage.getItem(RECENT_HOSTS_KEY),
      ])
      const theme: ThemeMode = rawTheme === 'dark' ? 'dark' : 'light'
      let recentHosts: RecentHost[] = []
      if (rawHosts) {
        const parsed = JSON.parse(rawHosts) as RecentHost[]
        if (Array.isArray(parsed)) recentHosts = parsed
      }
      set({
        hydrated: true,
        theme,
        palette: theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE,
        recentHosts,
      })
    } catch {
      set({ hydrated: true })
    }
  },

  setTheme: async (mode) => {
    set({
      theme: mode,
      palette: mode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE,
    })
    try {
      await AsyncStorage.setItem(THEME_KEY, mode)
    } catch {
      // ignore
    }
  },

  toggleTheme: async () => {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light'
    await get().setTheme(next)
  },

  setActiveTab: (activeTab) => set({ activeTab }),
  setIslandState: (islandState) => set({ islandState }),
  setNotchMode: (notchMode) => set({ notchMode }),
  setStreamActive: (streamActive) =>
    set((s) => ({
      streamActive,
      islandState: streamActive && s.islandState === 'idle' ? 'split' : s.islandState,
    })),
  setStreamPort: (streamPort) => set({ streamPort }),
  setTerminalFontSize: (terminalFontSize) => set({ terminalFontSize }),

  connectHost: async (rawUrl, port, saveToHistory) => {
    set({ connecting: true, connectError: null, islandState: 'compact' })
    try {
      const parsed = parseSshHostUrl(rawUrl, port)
      const result = await sshClient.connectPasswordless(rawUrl, parsed.port)

      if (saveToHistory) {
        const existing = get().recentHosts.filter(
          (h) => !(h.host === result.host && h.username === result.username && h.port === result.port),
        )
        const nextHosts: RecentHost[] = [
          {
            id: `${result.username}@${result.host}:${result.port}`,
            host: result.host,
            username: result.username,
            port: result.port,
            lastConnectedAt: Date.now(),
          },
          ...existing,
        ].slice(0, 8)
        set({ recentHosts: nextHosts })
        await AsyncStorage.setItem(RECENT_HOSTS_KEY, JSON.stringify(nextHosts))
      }

      set({
        session: result,
        connecting: false,
        connectError: null,
        activeTab: 'files',
        islandState: 'idle',
      })
      return true
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to SSH host.'
      set({
        connecting: false,
        connectError: msg,
        islandState: 'idle',
      })
      return false
    }
  },

  disconnect: async () => {
    const session = get().session
    if (session) {
      try {
        await sshClient.disconnect(session.sessionId)
      } catch {
        // ignore
      }
    }
    set({
      session: null,
      streamActive: false,
      transfers: [],
      islandState: 'idle',
      activeTab: 'files',
    })
  },

  refreshLatency: async () => {
    const session = get().session
    if (!session) return
    try {
      const latencyMs = await sshClient.ping(session.sessionId)
      set((s) => (s.session ? { session: { ...s.session, latencyMs } } : {}))
    } catch {
      // ignore transient ping failure
    }
  },

  removeRecentHost: async (id) => {
    const next = get().recentHosts.filter((h) => h.id !== id)
    set({ recentHosts: next })
    try {
      await AsyncStorage.setItem(RECENT_HOSTS_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  },

  clearRecentHosts: async () => {
    set({ recentHosts: [] })
    try {
      await AsyncStorage.removeItem(RECENT_HOSTS_KEY)
    } catch {
      // ignore
    }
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

    set((s) => ({
      transfers: [...newItems, ...s.transfers].slice(0, 20),
      islandState: 'compact',
    }))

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
        set((s) => ({
          transfers: s.transfers.map((t) =>
            t.id === item.id
              ? { ...t, status: 'complete', percent: 100, bytesSent: t.totalBytes }
              : t,
          ),
        }))
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed'
        const cancelled = msg.includes('UPLOAD_CANCELLED')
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
      get().flashIslandMessage(`Sent ${newItems.length} ${newItems.length === 1 ? 'file' : 'files'}`, 2600)
    }
  },

  updateUploadProgress: (transferId, bytesSent, totalBytes, percent, speedBytesPerSec) => {
    set((s) => ({
      transfers: s.transfers.map((t) =>
        t.id === transferId
          ? { ...t, bytesSent, totalBytes: Math.max(1, totalBytes), percent, speedBytesPerSec }
          : t,
      ),
    }))
  },

  cancelTransfer: async (transferId) => {
    await sshClient.cancelUpload(transferId)
    set((s) => ({
      transfers: s.transfers.map((t) =>
        t.id === transferId && (t.status === 'uploading' || t.status === 'queued')
          ? { ...t, status: 'cancelled' }
          : t,
      ),
    }))
  },

  cancelAllTransfers: async () => {
    const active = get().transfers.filter((t) => t.status === 'uploading' || t.status === 'queued')
    for (const item of active) {
      await sshClient.cancelUpload(item.id)
    }
    set((s) => ({
      transfers: s.transfers.map((t) =>
        t.status === 'uploading' || t.status === 'queued' ? { ...t, status: 'cancelled' } : t,
      ),
      islandState: 'idle',
    }))
  },

  clearFinishedTransfers: () => {
    set((s) => ({
      transfers: s.transfers.filter((t) => t.status === 'uploading' || t.status === 'queued'),
      islandState: 'idle',
    }))
  },

  flashIslandMessage: (message, durationMs = 2400) => {
    if (bannerTimer) clearTimeout(bannerTimer)
    set({ islandBannerText: message, islandState: 'compact' })
    bannerTimer = setTimeout(() => {
      set((s) => ({
        islandBannerText: null,
        islandState: s.streamActive ? 'split' : 'idle',
      }))
    }, durationMs)
  },
}))
