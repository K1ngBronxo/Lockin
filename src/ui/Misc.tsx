import React from 'react'
import type { IconType } from './icon'
import { Pressable, Switch, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'
import { T } from './Text'

export function ProgressBar({ value, tone = 'accent', height = 4 }: { value: number; tone?: 'accent' | 'neutral' | 'negative' | 'positive'; height?: number }) {
  const p = useTheme()
  const color = tone === 'accent' ? p.accent : tone === 'negative' ? p.negative : tone === 'positive' ? p.positive : p.textSecondary
  const pct = Math.max(0, Math.min(100, value))
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: p.raised, overflow: 'hidden' }}>
      <View style={{ width: `${pct}%`, height, backgroundColor: color, borderRadius: height / 2 }} />
    </View>
  )
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const p = useTheme()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.hairline, marginLeft: inset }} />
}

export function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string
  subtitle?: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  const p = useTheme()
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      onPress={() => onChange(!value)}
      style={styles.toggleRow}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body">{title}</T>
        {subtitle ? (
          <T variant="caption" tone="muted">
            {subtitle}
          </T>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: p.raised, true: p.accent }}
        thumbColor={value ? p.onAccent : p.textMuted}
        ios_backgroundColor={p.raised}
      />
    </Pressable>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: IconType
  title: string
  body?: string
  action?: React.ReactNode
}) {
  const p = useTheme()
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: p.raised, borderColor: p.hairline }]}>
        <Icon size={20} color={p.textMuted} strokeWidth={1.75} />
      </View>
      <T variant="label" weight="medium" align="center">
        {title}
      </T>
      {body ? (
        <T variant="caption" tone="muted" align="center" style={{ maxWidth: 300 }}>
          {body}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: space.sm }}>{action}</View> : null}
    </View>
  )
}

export function Keycap({
  label,
  onPress,
  active,
  wide,
  accessibilityLabel,
}: {
  label: string
  onPress: () => void
  active?: boolean
  wide?: boolean
  accessibilityLabel?: string
}) {
  const p = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        {
          minWidth: wide ? 56 : 40,
          backgroundColor: active ? p.accent : pressed ? p.raised : p.card,
          borderColor: active ? p.accent : p.hairlineStrong,
        },
      ]}
    >
      <T variant="meta" mono weight="medium" style={{ color: active ? p.onAccent : p.text }}>
        {label}
      </T>
    </Pressable>
  )
}

/** Responsive grid: lays children out in `columns` with equal gaps. */
export function Grid({
  columns,
  gap = space.md,
  children,
  style,
}: {
  columns: number
  gap?: number
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const items = React.Children.toArray(children).filter(Boolean)
  const rows: React.ReactNode[][] = []
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns))
  return (
    <View style={[{ gap }, style]}>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row', gap }}>
          {row.map((child, ci) => (
            <View key={ci} style={{ flex: 1, minWidth: 0 }}>
              {child}
            </View>
          ))}
          {row.length < columns
            ? Array.from({ length: columns - row.length }).map((_, k) => <View key={`pad-${k}`} style={{ flex: 1 }} />)
            : null}
        </View>
      ))}
    </View>
  )
}

/** Small stat: label, figure, optional caption. Numbers only, no decoration. */
export function Stat({ label, value, unit, caption, emphasis }: { label: string; value: string; unit?: string; caption?: string; emphasis?: boolean }) {
  const p = useTheme()
  return (
    <View style={[styles.stat, { backgroundColor: p.card, borderColor: p.hairline }]}>
      <T variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
        <T variant="figure" weight="medium" tabular tone={emphasis ? 'accent' : 'primary'} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </T>
        {unit ? (
          <T variant="caption" tone="muted">
            {unit}
          </T>
        ) : null}
      </View>
      {caption ? (
        <T variant="meta" tone="muted" mono numberOfLines={1}>
          {caption}
        </T>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.x5, paddingHorizontal: space.xxl },
  emptyIcon: { width: 44, height: 44, borderRadius: radius.control, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  key: { height: 36, paddingHorizontal: space.md, borderRadius: radius.tag, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stat: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: space.xs, minHeight: 104 },
})
