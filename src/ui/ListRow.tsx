import React from 'react'
import type { IconType } from './icon'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'
import { T } from './Text'

export interface ListRowProps {
  title: string
  subtitle?: string
  icon?: IconType
  leading?: React.ReactNode
  trailing?: React.ReactNode
  onPress?: () => void
  onLongPress?: () => void
  tone?: 'default' | 'danger'
  monoSubtitle?: boolean
  selected?: boolean
  divider?: boolean
  style?: StyleProp<ViewStyle>
}

export function ListRow({
  title,
  subtitle,
  icon: Icon,
  leading,
  trailing,
  onPress,
  onLongPress,
  tone = 'default',
  monoSubtitle,
  selected,
  divider,
  style,
}: ListRowProps) {
  const p = useTheme()
  const titleColor = tone === 'danger' ? p.negative : p.text
  const row = (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityState={{ selected }}
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: selected ? p.raised : pressed ? p.raised : 'transparent',
          borderBottomColor: p.hairline,
          borderBottomWidth: divider ? StyleSheet.hairlineWidth : 0,
        },
        trailing ? { flex: 1, borderBottomWidth: 0 } : style,
      ]}
    >
      {leading ?? (Icon ? (
        <View style={styles.iconBox}>
          <Icon size={18} color={tone === 'danger' ? p.negative : p.textSecondary} strokeWidth={1.75} />
        </View>
      ) : null)}
      <View style={styles.text}>
        <T variant="body" numberOfLines={1} style={{ color: titleColor }}>
          {title}
        </T>
        {subtitle ? (
          <T variant={monoSubtitle ? 'meta' : 'caption'} tone="muted" mono={monoSubtitle} numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
    </Pressable>
  )
  if (!trailing) return row
  // Beside the button, not inside it: VoiceOver cannot reach nested buttons.
  return (
    <View style={[styles.withTrailing, { borderBottomColor: p.hairline, borderBottomWidth: divider ? StyleSheet.hairlineWidth : 0 }, style]}>
      {row}
      {trailing}
    </View>
  )
}

const styles = StyleSheet.create({
  withTrailing: { flexDirection: 'row', alignItems: 'center', paddingRight: space.md },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.control,
  },
  iconBox: { width: 24, alignItems: 'center' },
  text: { flex: 1, gap: 2 },
})
