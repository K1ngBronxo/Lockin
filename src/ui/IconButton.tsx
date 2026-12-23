import React from 'react'
import type { IconType } from './icon'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius } from '../theme/tokens'
import { haptic } from '../hooks/useHaptics'
import { Glass, useGlass } from './Glass'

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
  const glass = useGlass() !== 'off'
  // Small buttons sit inside rows and fields, which are not glass.
  const glassFill = glass && size >= 40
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
          borderRadius: glass ? size / 2 : radius.control,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: glassFill ? 'transparent' : active ? p.raised : pressed ? p.raised : 'transparent',
          borderWidth: !glassFill && (bordered || active) ? 1 : 0,
          transform: [{ scale: glassFill && pressed ? 1.08 : 1 }],
          borderColor: p.hairline,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      {glassFill ? <Glass radius={size / 2} tint={active ? p.accent : undefined} /> : null}
      {/* The wrapper keeps the icon above the glass on web */}
      <View>
        <Icon size={18} color={active ? (glassFill ? p.onAccent : p.text) : color} strokeWidth={1.75} />
      </View>
    </Pressable>
  )
}
