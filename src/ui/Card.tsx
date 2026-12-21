import React from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { radius, space } from '../theme/tokens'

export interface CardProps {
  children: React.ReactNode
  padding?: number
  style?: StyleProp<ViewStyle>
  onPress?: () => void
  onLongPress?: () => void
  tone?: 'card' | 'sunken' | 'raised'
  accessibilityLabel?: string
}

export function Card({ children, padding = space.xl, style, onPress, onLongPress, tone = 'card', accessibilityLabel }: CardProps) {
  const p = useTheme()
  const base: ViewStyle = {
    backgroundColor: tone === 'card' ? p.card : tone === 'sunken' ? p.sunken : p.raised,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: p.hairline,
    padding,
  }
  if (onPress || onLongPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        onLongPress={onLongPress}
        style={({ pressed }) => [base, pressed && { backgroundColor: p.raised }, style]}
      >
        {children}
      </Pressable>
    )
  }
  return <View style={[base, style]}>{children}</View>
}
