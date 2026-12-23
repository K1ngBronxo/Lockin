import React from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'

/** Light spilling from behind the notch, in the accent color. */
export function Glow() {
  const p = useTheme()
  const { width } = useLayout()
  const height = Math.min(420, width)
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="0%" rx="75%" ry="100%">
            <Stop offset="0" stopColor={p.accent} stopOpacity={p.mode === 'dark' ? 0.26 : 0.22} />
            <Stop offset="0.5" stopColor={p.accent} stopOpacity={0.07} />
            <Stop offset="1" stopColor={p.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#glow)" />
      </Svg>
    </View>
  )
}
