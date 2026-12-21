import React from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { useTheme } from '../../theme/useTheme'
import { T } from '../../ui'

/** The mark: a rack unit with one amber LED. Same drawing as the app icon. */
export function Mark({ size = 28 }: { size?: number }) {
  const p = useTheme()
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityLabel="Lock in">
      <Rect x={1} y={1} width={30} height={30} rx={8} fill={p.primaryFill} />
      <Path d="M8 12.5h16M8 19.5h16" stroke={p.onPrimary} strokeOpacity={0.28} strokeWidth={1.5} strokeLinecap="round" />
      <Rect x={8} y={14.5} width={11} height={3} rx={1} fill={p.onPrimary} />
      <Rect x={21} y={14.5} width={3} height={3} rx={0.75} fill={p.accent} />
    </Svg>
  )
}

export function Wordmark({ compact }: { compact?: boolean }) {
  if (compact) return <Mark size={32} />
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Mark size={28} />
      <T variant="heading" weight="semibold">
        Lock in
      </T>
    </View>
  )
}
