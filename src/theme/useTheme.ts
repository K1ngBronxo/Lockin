import { useColorScheme } from 'react-native'
import { useLockinStore } from '../store/useLockinStore'
import { ACCENTS, DARK, LIGHT, TERMINAL_THEMES, type AccentKey, type Palette, type TerminalThemeKey, type ThemeMode } from './tokens'

const cache = new Map<string, Palette>()

function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** Cached, so the palette object is stable until a preference changes. */
function buildPalette(mode: ThemeMode, accentKey: AccentKey, terminalKey: TerminalThemeKey): Palette {
  const key = `${mode}/${accentKey}/${terminalKey}`
  const hit = cache.get(key)
  if (hit) return hit
  const accent = ACCENTS[accentKey] ?? ACCENTS.amber
  const terminal = TERMINAL_THEMES[terminalKey] ?? TERMINAL_THEMES.graphite
  const fill = mode === 'dark' ? accent.dark : accent.light
  const palette: Palette = {
    ...(mode === 'light' ? LIGHT : DARK),
    accent: fill,
    onAccent: accent.on,
    accentInk: mode === 'dark' ? accent.dark : accent.lightInk,
    accentSoft: rgba(fill, 0.14),
    terminalBg: terminal.bg,
    terminalText: terminal.text,
    terminalMuted: terminal.muted,
    terminalAnsi: terminal.ansi,
  }
  cache.set(key, palette)
  return palette
}

export function useTheme(): Palette {
  const pref = useLockinStore((s) => s.prefs.theme)
  const accent = useLockinStore((s) => s.prefs.accent)
  const terminal = useLockinStore((s) => s.prefs.terminalTheme)
  const system = useColorScheme()
  const mode = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref
  return buildPalette(mode, accent, terminal)
}
