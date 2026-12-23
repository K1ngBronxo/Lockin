/**
 * Lock in design tokens.
 *
 * Direction: exact, nocturnal, unhurried. A server rack at night:
 * graphite surfaces, hairline borders, one "LED" accent used rarely. Amber by
 * default, the user can pick another.
 * Richness lives in the Monitor charts and the terminal, never in the chrome.
 */

export type ThemeMode = 'light' | 'dark'
export type ThemePreference = 'system' | ThemeMode

export interface Palette {
  mode: ThemeMode
  /** Deepest surface: nav rail, terminal frame */
  sunken: string
  bg: string
  card: string
  /** Inputs, active rows, pressed states */
  raised: string
  hairline: string
  hairlineStrong: string
  text: string
  textSecondary: string
  textMuted: string
  /** Accent fill (buttons, selection) */
  accent: string
  /** Text on accent fill */
  onAccent: string
  /** Accent used as ink on the surface */
  accentInk: string
  accentSoft: string
  primaryFill: string
  onPrimary: string
  positive: string
  negative: string
  warning: string
  scrim: string
  terminalBg: string
  terminalText: string
  terminalMuted: string
  terminalAnsi: string[]
  chartGrid: string
  /** Neutral steps for secondary chart series */
  chartNeutral: string
}

const DARK_ANSI = [
  '#5A5A60', '#F0716A', '#6CCB8E', '#E5B95C', '#6FA8F5', '#C58CF0', '#5CC8CF', '#D6D6D4',
  '#85858B', '#FF948C', '#90E3AC', '#F7D27F', '#98C3FF', '#DBB0FF', '#86E2E8', '#FFFFFF',
]

export const DARK: Palette = {
  mode: 'dark',
  sunken: '#0F0F10',
  bg: '#141415',
  card: '#19191B',
  raised: '#232325',
  hairline: 'rgba(237,237,237,0.08)',
  hairlineStrong: 'rgba(237,237,237,0.14)',
  text: '#EDEDED',
  textSecondary: '#A1A1A6',
  textMuted: '#85858B',
  accent: '#F2A33A',
  onAccent: '#1A1206',
  accentInk: '#F2A33A',
  accentSoft: 'rgba(242,163,58,0.14)',
  primaryFill: '#EDEDED',
  onPrimary: '#141415',
  positive: '#4CC38A',
  negative: '#E5484D',
  warning: '#F2A33A',
  scrim: 'rgba(0,0,0,0.56)',
  terminalBg: '#0B0B0C',
  terminalText: '#E4E4E2',
  terminalMuted: '#7C7C80',
  terminalAnsi: DARK_ANSI,
  chartGrid: 'rgba(237,237,237,0.06)',
  chartNeutral: '#55555A',
}

export const LIGHT: Palette = {
  mode: 'light',
  sunken: '#F2F2F3',
  bg: '#FAFAFA',
  card: '#FFFFFF',
  raised: '#F4F4F5',
  hairline: 'rgba(23,23,23,0.08)',
  hairlineStrong: 'rgba(23,23,23,0.14)',
  text: '#171717',
  textSecondary: '#525252',
  textMuted: '#737373',
  accent: '#E8952A',
  onAccent: '#1A1206',
  accentInk: '#9A5B00',
  accentSoft: 'rgba(232,149,42,0.14)',
  primaryFill: '#171717',
  onPrimary: '#FFFFFF',
  positive: '#16A34A',
  negative: '#DC2626',
  warning: '#B45309',
  scrim: 'rgba(0,0,0,0.32)',
  terminalBg: '#141415',
  terminalText: '#E4E4E2',
  terminalMuted: '#7C7C80',
  terminalAnsi: DARK_ANSI,
  chartGrid: 'rgba(23,23,23,0.06)',
  chartNeutral: '#B4B4B8',
}

export type AccentKey = 'amber' | 'mint' | 'ice' | 'violet' | 'coral'

interface Accent {
  label: string
  /** Fill and ink on dark surfaces */
  dark: string
  /** Fill on light surfaces */
  light: string
  /** Text on light surfaces (4.5:1 or better on white) */
  lightInk: string
  on: string
}

export const ACCENTS: Record<AccentKey, Accent> = {
  amber: { label: 'Amber', dark: '#F2A33A', light: '#E8952A', lightInk: '#9A5B00', on: '#1A1206' },
  mint: { label: 'Mint', dark: '#5BE3A6', light: '#34C98A', lightInk: '#0B7048', on: '#04170E' },
  ice: { label: 'Ice', dark: '#6CC7FF', light: '#3FA9EC', lightInk: '#0B669E', on: '#04131D' },
  violet: { label: 'Violet', dark: '#B79CFF', light: '#9A7BF2', lightInk: '#6440CC', on: '#120A26' },
  coral: { label: 'Coral', dark: '#FF8A73', light: '#F27059', lightInk: '#B23A22', on: '#210905' },
}

export type TerminalThemeKey = 'graphite' | 'phosphor' | 'midnight' | 'ember' | 'paper'

export interface TerminalTheme {
  label: string
  bg: string
  text: string
  muted: string
  /** black, red, green, yellow, blue, magenta, cyan, white, then the bright eight */
  ansi: string[]
}

export const TERMINAL_THEMES: Record<TerminalThemeKey, TerminalTheme> = {
  graphite: { label: 'Graphite', bg: '#0B0B0C', text: '#E4E4E2', muted: '#7C7C80', ansi: DARK_ANSI },
  phosphor: {
    label: 'Phosphor',
    bg: '#04110A',
    text: '#7CF5AC',
    muted: '#3F8A60',
    ansi: [
      '#2F6B4A', '#F2857B', '#7CF5AC', '#D9F06C', '#62D6C3', '#A8E8A0', '#6BF0DA', '#C9FFDE',
      '#4E9A70', '#FFA79F', '#A6FFC9', '#EBFF97', '#8EF0DF', '#C8FFC0', '#9BFFF0', '#F0FFF6',
    ],
  },
  midnight: {
    label: 'Midnight',
    bg: '#0B1020',
    text: '#D5DDF5',
    muted: '#6E7BA3',
    ansi: [
      '#4A5680', '#FF7B93', '#7FE0B0', '#F5CD79', '#7EA8FF', '#C79BFF', '#6FD6F2', '#D5DDF5',
      '#6E7BA3', '#FF9FB1', '#A5F2CB', '#FFE09F', '#A6C4FF', '#DDBFFF', '#9BE8FC', '#FFFFFF',
    ],
  },
  ember: {
    label: 'Ember',
    bg: '#160C04',
    text: '#FFB866',
    muted: '#9A6A38',
    ansi: [
      '#7A5530', '#FF7A55', '#D8C464', '#FFD479', '#E0A07A', '#FF9E80', '#F0C9A0', '#FFE0BC',
      '#A67C50', '#FF9D80', '#F0DF8C', '#FFE5A6', '#F5BE9C', '#FFBFA8', '#FFE2C6', '#FFF5E8',
    ],
  },
  paper: {
    label: 'Paper',
    bg: '#F7F4EC',
    text: '#2B2A27',
    muted: '#7A766B',
    ansi: [
      '#2B2A27', '#B3362B', '#2F7A3F', '#8A6100', '#2B5FB0', '#8440A8', '#11717A', '#5F5B52',
      '#6B675D', '#C94A3D', '#3B8A4B', '#9C7010', '#3B70C4', '#9753BC', '#1C818B', '#2B2A27',
    ],
  },
}

/** 4px grid */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  x3: 32,
  x4: 40,
  x5: 48,
} as const

export const radius = {
  tag: 6,
  control: 10,
  card: 16,
  panel: 22,
} as const

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const

export const type = {
  meta: { fontSize: 12, lineHeight: 16 },
  caption: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 22 },
  label: { fontSize: 14, lineHeight: 20 },
  heading: { fontSize: 17, lineHeight: 24 },
  title: { fontSize: 24, lineHeight: 30 },
  figure: { fontSize: 28, lineHeight: 32 },
  display: { fontSize: 34, lineHeight: 40 },
} as const

export const motion = {
  fast: 140,
  base: 200,
  enter: 320,
} as const

/** Layout breakpoints (dp) */
export const breakpoints = {
  medium: 600,
  expanded: 960,
} as const

export const layout = {
  maxContent: 1200,
  railWidth: 80,
  sidebarWidth: 248,
  bottomBarHeight: 64,
  floatingBarHeight: 64,
  statusStripHeight: 44,
  touch: 44,
} as const
