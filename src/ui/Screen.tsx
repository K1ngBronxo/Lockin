import React from 'react'
import { ScrollView, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/useTheme'
import { useLayout } from '../hooks/useLayout'
import { useBottomSpace } from '../hooks/useBottomSpace'
import { layout, space } from '../theme/tokens'
import { T } from './Text'

/** Centers content and caps it at the max content width with responsive gutters. */
export function Page({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { gutter } = useLayout()
  return (
    <View style={[{ width: '100%', maxWidth: layout.maxContent, alignSelf: 'center', paddingHorizontal: gutter }, style]}>
      {children}
    </View>
  )
}

export function ScreenHeader({
  title,
  meta,
  actions,
  children,
}: {
  title: string
  meta?: string
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  const { size } = useLayout()
  return (
    <Page style={{ paddingTop: size === 'compact' ? space.lg : space.xxl, paddingBottom: space.md, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="title" weight="medium" numberOfLines={1}>
            {title}
          </T>
          {meta ? (
            <T variant="meta" tone="muted" mono numberOfLines={1}>
              {meta}
            </T>
          ) : null}
        </View>
        {actions ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>{actions}</View> : null}
      </View>
      {children}
    </Page>
  )
}

export function ScreenScroll({
  children,
  refreshControl,
  bottomInset = 0,
}: {
  children: React.ReactNode
  refreshControl?: React.ReactElement<RefreshControlProps>
  bottomInset?: number
}) {
  const p = useTheme()
  const bottomSpace = useBottomSpace()
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ paddingBottom: space.x3 + bottomInset + bottomSpace }}
      scrollIndicatorInsets={{ bottom: bottomSpace }}
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      <Page style={{ gap: space.x3 }}>{children}</Page>
    </ScrollView>
  )
}
