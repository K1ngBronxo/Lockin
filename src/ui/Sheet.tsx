import React from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { X } from 'lucide-react-native'
import { useTheme } from '../theme/useTheme'
import { useLayout } from '../hooks/useLayout'
import { radius, space } from '../theme/tokens'
import { T } from './Text'
import { IconButton } from './IconButton'

export interface SheetProps {
  visible: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  children: React.ReactNode
  footer?: React.ReactNode
  /** Let the body scroll (default true) */
  scroll?: boolean
  /** Take most of the screen height (editors, logs) */
  tall?: boolean
  contentStyle?: StyleProp<ViewStyle>
}

/**
 * Bottom sheet on phones, centered dialog on tablets and landscape.
 * Hardware back closes it via onRequestClose.
 */
export function Sheet({ visible, onClose, title, subtitle, children, footer, scroll = true, tall, contentStyle }: SheetProps) {
  const p = useTheme()
  const { size, height } = useLayout()
  const insets = useSafeAreaInsets()
  const dialog = size !== 'compact'

  const Body = scroll ? ScrollView : View
  const bodyProps = scroll ? { keyboardShouldPersistTaps: 'handled' as const, showsVerticalScrollIndicator: false } : {}

  return (
    <Modal visible={visible} transparent animationType={dialog ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.root, dialog ? styles.rootDialog : styles.rootSheet]}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: p.scrim }]} onPress={onClose} accessibilityLabel="Close" />
          <View
            style={[
              styles.panel,
              {
                backgroundColor: p.card,
                borderColor: p.hairline,
                maxHeight: dialog ? height * 0.86 : height * 0.92,
                height: tall ? (dialog ? height * 0.8 : height * 0.9) : undefined,
              },
              dialog
                ? { width: '100%', maxWidth: tall ? 760 : 520, borderRadius: radius.panel }
                : {
                    width: '100%',
                    borderTopLeftRadius: radius.panel,
                    borderTopRightRadius: radius.panel,
                    paddingBottom: Math.max(insets.bottom, space.lg),
                  },
            ]}
          >
            {!dialog ? <View style={[styles.handle, { backgroundColor: p.hairlineStrong }]} /> : null}
            {title ? (
              <View style={styles.header}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="heading" weight="medium" numberOfLines={1}>
                    {title}
                  </T>
                  {subtitle ? (
                    <T variant="caption" tone="muted" numberOfLines={2}>
                      {subtitle}
                    </T>
                  ) : null}
                </View>
                <IconButton icon={X} label="Close" onPress={onClose} size={36} />
              </View>
            ) : null}
            <Body {...bodyProps} style={tall || !scroll ? { flex: 1 } : undefined} contentContainerStyle={scroll ? [styles.body, contentStyle] : undefined}>
              {scroll ? children : <View style={[styles.body, { flex: 1 }, contentStyle]}>{children}</View>}
            </Body>
            {footer ? <View style={[styles.footer, { borderTopColor: p.hairline }]}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootSheet: { justifyContent: 'flex-end' },
  rootDialog: { justifyContent: 'center', alignItems: 'center', padding: space.xxl },
  panel: { borderWidth: 1, overflow: 'hidden' },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: space.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.xl,
    paddingRight: space.md,
    paddingTop: space.md,
    paddingBottom: space.xs,
  },
  body: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.lg, gap: space.md },
  footer: {
    flexDirection: 'row',
    gap: space.md,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
