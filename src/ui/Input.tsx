import React, { forwardRef } from 'react'
import type { IconType } from './icon'
import { StyleSheet, TextInput, View, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { font, radius, space } from '../theme/tokens'
import { T } from './Text'

export interface InputProps extends TextInputProps {
  label?: string
  icon?: IconType
  trailing?: React.ReactNode
  mono?: boolean
  containerStyle?: StyleProp<ViewStyle>
  hint?: string
  error?: string | null
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  { label, icon: Icon, trailing, mono, containerStyle, hint, error, style, ...rest },
  ref,
) {
  const p = useTheme()
  return (
    <View style={[{ gap: space.sm }, containerStyle]}>
      {label ? (
        <T variant="caption" tone="secondary" weight="medium">
          {label}
        </T>
      ) : null}
      <View
        style={[
          styles.box,
          { backgroundColor: p.raised, borderColor: error ? p.negative : p.hairline },
        ]}
      >
        {Icon ? <Icon size={16} color={p.textMuted} strokeWidth={1.75} /> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={p.textMuted}
          selectionColor={p.accent}
          cursorColor={p.accent}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardAppearance={p.mode}
          {...rest}
          style={[
            styles.input,
            { color: p.text, fontFamily: mono ? font.mono : font.regular },
            style,
          ]}
        />
        {trailing}
      </View>
      {error ? (
        <T variant="caption" tone="negative">
          {error}
        </T>
      ) : hint ? (
        <T variant="caption" tone="muted">
          {hint}
        </T>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  box: {
    minHeight: 44,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: space.sm,
  },
})
