import React from 'react'
import { Text as RNText, type TextProps, type TextStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { font, type as typeScale } from '../theme/tokens'

export type TextVariant = keyof typeof typeScale
export type TextTone = 'primary' | 'secondary' | 'muted' | 'accent' | 'positive' | 'negative' | 'inverse'

export interface TProps extends TextProps {
  variant?: TextVariant
  tone?: TextTone
  weight?: 'regular' | 'medium' | 'semibold'
  mono?: boolean
  align?: TextStyle['textAlign']
  tabular?: boolean
}

export function T({
  variant = 'body',
  tone = 'primary',
  weight = 'regular',
  mono = false,
  align,
  tabular,
  style,
  ...rest
}: TProps) {
  const p = useTheme()
  const color =
    tone === 'primary'
      ? p.text
      : tone === 'secondary'
        ? p.textSecondary
        : tone === 'muted'
          ? p.textMuted
          : tone === 'accent'
            ? p.accentInk
            : tone === 'positive'
              ? p.positive
              : tone === 'negative'
                ? p.negative
                : p.onPrimary
  const family = mono
    ? weight === 'regular'
      ? font.mono
      : font.monoMedium
    : weight === 'semibold'
      ? font.semibold
      : weight === 'medium'
        ? font.medium
        : font.regular
  return (
    <RNText
      {...rest}
      style={[
        typeScale[variant],
        { color, fontFamily: family, textAlign: align },
        tabular || mono ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  )
}
