import React from 'react'
import type { IconType } from './icon'
import { Pressable, StyleSheet, View } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'
import { haptic } from '../hooks/useHaptics'
import { T } from './Text'
import { Glass, useGlass } from './Glass'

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
  const glass = useGlass() !== 'off'
  return (
    <View style={[styles.track, { backgroundColor: p.raised, borderColor: p.hairline }, glass && { borderRadius: 22 }]} accessibilityRole="tablist">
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
              // Icon-only controls have a set width, there is nothing to stretch to.
              compact && Icon && styles.iconSeg,
              glass && { borderRadius: 18 },
              active && !glass && { backgroundColor: p.card, borderColor: p.hairlineStrong, borderWidth: 1 },
            ]}
          >
            {active && glass ? <Glass radius={compact ? 14 : 16} /> : null}
            {Icon ? (
              <View>
                <Icon size={16} color={active ? p.text : p.textMuted} strokeWidth={1.75} />
              </View>
            ) : null}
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
  iconSeg: { flex: 0, flexBasis: 'auto', width: 42, paddingHorizontal: 0 },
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
