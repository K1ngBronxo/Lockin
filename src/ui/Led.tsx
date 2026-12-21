import React from 'react'
import { View } from 'react-native'
import { useTheme } from '../theme/useTheme'

export type LedState = 'on' | 'busy' | 'off' | 'fault'

/** Signature detail: a small square rack LED. Static, never pulses. */
export function Led({ state, size = 8 }: { state: LedState; size?: number }) {
  const p = useTheme()
  const color =
    state === 'on' ? p.positive : state === 'busy' ? p.accent : state === 'fault' ? p.negative : p.textMuted
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 2,
        backgroundColor: state === 'off' ? 'transparent' : color,
        borderWidth: state === 'off' ? 1.5 : 0,
        borderColor: color,
      }}
    />
  )
}
