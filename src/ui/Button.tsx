import React from 'react'
import type { IconType } from './icon'
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'
import { haptic } from '../hooks/useHaptics'
import { T } from './Text'

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'

export interface ButtonProps {
  label: string
  onPress?: () => void
  variant?: ButtonVariant
  size?: 'md' | 'sm'
  icon?: IconType
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  flex?: boolean
  accessibilityHint?: string
}

export function Button({
  label,
  onPress,
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  loading,
  disabled,
  style,
  flex,
  accessibilityHint,
}: ButtonProps) {
  const p = useTheme()
  const bg =
    variant === 'primary'
      ? p.primaryFill
      : variant === 'accent'
        ? p.accent
        : variant === 'secondary'
          ? p.raised
          : 'transparent'
  const fg =
    variant === 'primary'
      ? p.onPrimary
      : variant === 'accent'
        ? p.onAccent
        : variant === 'danger'
          ? p.negative
          : p.text
  const height = size === 'md' ? 44 : 36
  const isDisabled = disabled || loading
  const muted = disabled && !loading && (variant === 'primary' || variant === 'accent')

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={() => {
        haptic('select')
        onPress?.()
      }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          paddingHorizontal: size === 'md' ? space.xl : space.md,
          backgroundColor: muted ? p.raised : bg,
          borderColor: variant === 'secondary' || variant === 'danger' ? p.hairlineStrong : 'transparent',
          borderWidth: variant === 'secondary' || variant === 'danger' ? StyleSheet.hairlineWidth : 0,
          opacity: muted ? 1 : isDisabled ? 0.45 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        flex && { flex: 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={muted ? p.textMuted : fg} />
      ) : (
        <View style={styles.inner}>
          {Icon ? <Icon size={size === 'md' ? 18 : 16} color={muted ? p.textMuted : fg} strokeWidth={1.75} /> : null}
          <T variant="label" weight="medium" style={{ color: muted ? p.textMuted : fg }} numberOfLines={1}>
            {label}
          </T>
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
})
