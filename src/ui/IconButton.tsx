import React from 'react'
import type { IconType } from './icon'
import { Pressable, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius } from '../theme/tokens'
import { haptic } from '../hooks/useHaptics'

export interface IconButtonProps {
  icon: IconType
  label: string
  onPress?: () => void
  onLongPress?: () => void
  active?: boolean
  tone?: 'default' | 'muted' | 'danger' | 'accent'
  size?: number
  disabled?: boolean
  bordered?: boolean
  style?: StyleProp<ViewStyle>
}

export function IconButton({
  icon: Icon,
  label,
  onPress,
  onLongPress,
  active,
  tone = 'default',
  size = 40,
  disabled,
  bordered,
  style,
}: IconButtonProps) {
  const p = useTheme()
  const color =
    tone === 'danger' ? p.negative : tone === 'accent' ? p.accentInk : tone === 'muted' ? p.textMuted : p.textSecondary
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        haptic('select')
        onPress?.()
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: radius.control,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: active ? p.raised : pressed ? p.raised : 'transparent',
          borderWidth: bordered || active ? 1 : 0,
          borderColor: p.hairline,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Icon size={18} color={active ? p.text : color} strokeWidth={1.75} />
    </Pressable>
  )
}
