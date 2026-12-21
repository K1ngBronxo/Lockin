export type ThemeMode = 'light' | 'dark'

export interface ThemePalette {
  mode: ThemeMode
  bg: string
  card: string
  cardElevated: string
  surfaceSubtle: string
  ink: string
  inkSecondary: string
  inkMuted: string
  border: string
  borderStrong: string
  glassBg: string
  glassBorder: string
  glassHighlight: string
  islandBg: string
  islandInk: string
  islandMuted: string
  primaryBtnBg: string
  primaryBtnInk: string
  terminalBg: string
  terminalInk: string
  terminalMuted: string
  danger: string
  success: string
}

export const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#F7F7F8',
  card: '#FFFFFF',
  cardElevated: '#FFFFFF',
  surfaceSubtle: '#EFEFF2',
  ink: '#141416',
  inkSecondary: '#4E4E56',
  inkMuted: '#868692',
  border: '#E6E6EA',
  borderStrong: '#D2D2DA',
  glassBg: 'rgba(255, 255, 255, 0.84)',
  glassBorder: 'rgba(20, 20, 22, 0.10)',
  glassHighlight: 'rgba(255, 255, 255, 0.96)',
  islandBg: '#141416',
  islandInk: '#F5F5F7',
  islandMuted: '#9A9AA6',
  primaryBtnBg: '#141416',
  primaryBtnInk: '#FFFFFF',
  terminalBg: '#111215',
  terminalInk: '#ECECF0',
  terminalMuted: '#7E808A',
  danger: '#C93434',
  success: '#1D7A4C',
}

export const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#0E0E11',
  card: '#17171B',
  cardElevated: '#1D1D23',
  surfaceSubtle: '#222229',
  ink: '#F5F5F7',
  inkSecondary: '#A8A8B3',
  inkMuted: '#70707C',
  border: '#26262E',
  borderStrong: '#383844',
  glassBg: 'rgba(23, 23, 27, 0.84)',
  glassBorder: 'rgba(255, 255, 255, 0.10)',
  glassHighlight: 'rgba(255, 255, 255, 0.12)',
  islandBg: '#1C1C22',
  islandInk: '#F5F5F7',
  islandMuted: '#8E8E9B',
  primaryBtnBg: '#F5F5F7',
  primaryBtnInk: '#141416',
  terminalBg: '#0B0B0E',
  terminalInk: '#ECECF0',
  terminalMuted: '#7A7C88',
  danger: '#E05252',
  success: '#34B374',
}

export const FONT_SANS = 'Inter'
export const FONT_MONO = 'JetBrainsMono'
