import { useColorScheme } from 'react-native'
import { useLockinStore } from '../store/useLockinStore'
import { DARK, LIGHT, type Palette } from './tokens'

export function useTheme(): Palette {
  const pref = useLockinStore((s) => s.prefs.theme)
  const system = useColorScheme()
  const mode = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref
  return mode === 'light' ? LIGHT : DARK
}
