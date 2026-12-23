import React from 'react'
import { Platform, StyleSheet, View, type ColorValue, type ViewProps } from 'react-native'
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core'
import { BlurView } from 'expo-blur'
import { useLockinStore } from '../store/useLockinStore'
import { useTheme } from '../theme/useTheme'

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<{ isLiquidGlass: boolean }>('LockinGlass') : null

type NativeProps = ViewProps & { clear: boolean; dark: boolean; tint?: ColorValue; radius: number }
const NativeGlass = native ? requireNativeViewManager<NativeProps>('LockinGlass') : null

/** The system draws Liquid Glass itself (iOS 26 and later). */
export const SYSTEM_GLASS = native?.isLiquidGlass ?? false
export const GLASS_SUPPORTED = Boolean(NativeGlass) || Platform.OS === 'web'

export type GlassMode = 'off' | 'frosted' | 'clear'

export function useGlass(): GlassMode {
  const mode = useLockinStore((s) => s.prefs.glass)
  return GLASS_SUPPORTED ? mode : 'off'
}

/**
 * Glass background that fills its parent. Put it first, with the content after
 * it. Renders nothing when glass is off, so give the parent its own fill then.
 */
export function Glass({ radius, tint }: { radius: number; tint?: string }) {
  const p = useTheme()
  const mode = useGlass()
  if (mode === 'off') return null
  const dark = p.mode === 'dark'
  if (NativeGlass) {
    return <NativeGlass style={StyleSheet.absoluteFill} pointerEvents="none" clear={mode === 'clear'} dark={dark} tint={tint} radius={radius} />
  }
  return (
    <BlurView
      pointerEvents="none"
      intensity={mode === 'clear' ? 30 : 60}
      tint={dark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'}
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: p.hairlineStrong }]}
    >
      {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: mode === 'clear' ? 0.7 : 0.88 }]} /> : null}
    </BlurView>
  )
}
