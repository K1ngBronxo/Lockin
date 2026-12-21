import React from 'react'
import type { IconType } from './icon'
import { Pressable, StyleSheet, View } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'
import { haptic } from '../hooks/useHaptics'
import { T } from './Text'

export interface SegmentOption<V extends string> {
  value: V
  label: string
  icon?: IconType
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  compact,
}: {
  options: SegmentOption<V>[]
  value: V
  onChange: (v: V) => void
  compact?: boolean
}) {
  const p = useTheme()
  return (
    <View style={[styles.track, { backgroundColor: p.raised, borderColor: p.hairline }]} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value
        const Icon = o.icon
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              haptic('select')
              onChange(o.value)
            }}
            style={[
              styles.seg,
              { height: compact ? 28 : 32 },
              active && { backgroundColor: p.card, borderColor: p.hairlineStrong, borderWidth: 1 },
            ]}
          >
            {Icon ? <Icon size={16} color={active ? p.text : p.textMuted} strokeWidth={1.75} /> : null}
            {!Icon || !compact ? (
              <T variant="caption" weight={active ? 'medium' : 'regular'} tone={active ? 'primary' : 'secondary'}>
                {o.label}
              </T>
            ) : null}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 3, borderRadius: radius.control, borderWidth: 1, gap: 2 },
  seg: {
    flex: 1,
    flexDirection: 'row',
    gap: space.xs + 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.control - 3,
  },
})
