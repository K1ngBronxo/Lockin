/**
 * Lock in design tokens.
 *
 * Direction: exact, nocturnal, unhurried. A server rack at night:
 * graphite surfaces, hairline borders, one amber "LED" accent used rarely.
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
  chartGrid: string
  /** Neutral steps for secondary chart series */
  chartNeutral: string
}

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
  chartGrid: 'rgba(23,23,23,0.06)',
  chartNeutral: '#B4B4B8',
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
  card: 14,
  panel: 18,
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
  statusStripHeight: 44,
  touch: 44,
} as const
