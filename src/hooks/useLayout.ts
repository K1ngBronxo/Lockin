import { useWindowDimensions } from 'react-native'
import { breakpoints } from '../theme/tokens'

export type SizeClass = 'compact' | 'medium' | 'expanded'

export interface LayoutInfo {
  width: number
  height: number
  size: SizeClass
  isLandscape: boolean
  /** Horizontal page padding for the current size */
  gutter: number
  /** Columns for a card grid */
  columns: number
}

export function useLayout(): LayoutInfo {
  const { width, height } = useWindowDimensions()
  const size: SizeClass =
    width >= breakpoints.expanded ? 'expanded' : width >= breakpoints.medium ? 'medium' : 'compact'
  return {
    width,
    height,
    size,
    isLandscape: width > height,
    gutter: size === 'compact' ? 16 : size === 'medium' ? 24 : 32,
    columns: size === 'compact' ? 2 : size === 'medium' ? 3 : 4,
  }
}
