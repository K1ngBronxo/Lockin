import { Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { layout } from '../theme/tokens'
import { useLayout } from './useLayout'

/** iPhone uses a floating glass tab bar that content scrolls under. */
export const FLOATING_BAR = Platform.OS === 'ios' || Platform.OS === 'web'

/** Distance from the screen edge to the floating bar. */
export function useFloatingBarOffset(): number {
  const insets = useSafeAreaInsets()
  // Sits just above the home indicator, or 12 on phones with a home button.
  return Math.max(insets.bottom - 8, 12)
}

/** Room a screen must leave at the bottom so the tab bar covers nothing. */
export function useBottomSpace(): number {
  const { size } = useLayout()
  const offset = useFloatingBarOffset()
  return FLOATING_BAR && size === 'compact' ? layout.floatingBarHeight + offset : 0
}
