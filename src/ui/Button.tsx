import React from 'react'
import type { IconType } from './icon'
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'
import { haptic } from '../hooks/useHaptics'
import { T } from './Text'
import { Glass, useGlass } from './Glass'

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
  const glass = useGlass() !== 'off'
  const glassFill = glass && variant !== 'ghost' && !muted
  const outlined = !glassFill && (variant === 'secondary' || variant === 'danger')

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
          borderRadius: glass ? height / 2 : radius.control,
          backgroundColor: muted ? p.raised : glassFill ? 'transparent' : bg,
          borderColor: outlined ? p.hairlineStrong : 'transparent',
          borderWidth: outlined ? StyleSheet.hairlineWidth : 0,
          opacity: muted ? 1 : isDisabled ? 0.45 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? (glassFill ? 1.03 : 0.98) : 1 }],
        },
        flex && { flex: 1 },
        style,
      ]}
    >
      {glassFill ? <Glass radius={height / 2} tint={variant === 'accent' || variant === 'primary' ? bg : undefined} /> : null}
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
})
