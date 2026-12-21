import React from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { space } from '../theme/tokens'
import { T } from './Text'

export function Section({
  title,
  meta,
  action,
  children,
  style,
}: {
  title?: string
  meta?: string
  action?: React.ReactNode
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[{ gap: space.md }, style]}>
      {title || action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: space.sm }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
            {title ? (
              <T variant="label" weight="medium">
                {title}
              </T>
            ) : null}
            {meta ? (
              <T variant="meta" tone="muted" mono>
                {meta}
              </T>
            ) : null}
          </View>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  )
}
