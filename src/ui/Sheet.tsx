import React, { useEffect, useRef, useState } from 'react'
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
import { Glass, useGlass } from './Glass'
import { useLockinStore } from '../store/useLockinStore'
import { T } from './Text'
import { IconButton } from './IconButton'

/**
 * iOS shows one modal at a time and drops a second one that is presented while
 * the first is still closing. Sheets wait here for their turn.
 */
let presenting: symbol | null = null
const waiting = new Set<() => void>()

function release(id: symbol) {
  if (presenting !== id) return
  presenting = null
  Array.from(waiting).forEach((fn) => fn())
}

/** Resolves when no sheet is on screen, so a system sheet can be shown. */
export function sheetsClosed(): Promise<void> {
  if (!presenting) return Promise.resolve()
  return new Promise((resolve) => {
    const check = () => {
      if (presenting) return
      waiting.delete(check)
      resolve()
    }
    waiting.add(check)
  })
}

function useModalTurn(wanted: boolean) {
  const id = useRef(Symbol('sheet')).current
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (Platform.OS !== 'ios') return
    if (wanted) {
      const take = () => {
        if (presenting && presenting !== id) return
        presenting = id
        waiting.delete(take)
        setShown(true)
      }
      waiting.add(take)
      take()
      return () => void waiting.delete(take)
    }
    setShown(false)
    // onDismiss releases the turn. This is the fallback if it never fires.
    const timer = setTimeout(() => release(id), 700)
    return () => clearTimeout(timer)
  }, [wanted, id])
  useEffect(() => () => release(id), [id])
  return { shown: Platform.OS === 'ios' ? shown && wanted : wanted, onDismiss: () => release(id) }
}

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
  const glass = useGlass() !== 'off'
  // Text-heavy sheets (editor, logs) stay solid so they are easy to read.
  const glassPanel = glass && !tall
  const locked = useLockinStore((s) => s.locked)
  const { shown, onDismiss } = useModalTurn(visible && !locked)

  const Body = scroll ? ScrollView : View
  const bodyProps = scroll ? { keyboardShouldPersistTaps: 'handled' as const, showsVerticalScrollIndicator: false } : {}

  return (
    <Modal
      visible={shown}
      transparent
      animationType={dialog ? 'fade' : 'slide'}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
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
                backgroundColor: glassPanel ? 'transparent' : p.card,
                borderColor: p.hairline,
                borderWidth: glassPanel ? 0 : 1,
                maxHeight: dialog ? height * 0.86 : height * 0.92,
                height: tall ? (dialog ? height * 0.8 : height * 0.9) : undefined,
              },
              dialog
                ? { width: '100%', maxWidth: tall ? 760 : 520, borderRadius: glassPanel ? GLASS_RADIUS : radius.panel }
                : glassPanel
                  ? { marginHorizontal: space.sm, marginBottom: Math.max(insets.bottom - space.lg, space.sm), borderRadius: GLASS_RADIUS, paddingBottom: space.sm }
                  : {
                    width: '100%',
                    borderTopLeftRadius: radius.panel,
                    borderTopRightRadius: radius.panel,
                    paddingBottom: Math.max(insets.bottom, space.lg),
                  },
            ]}
          >
            {glassPanel ? <Glass radius={GLASS_RADIUS} tint={p.mode === 'dark' ? 'rgba(20,20,22,0.55)' : 'rgba(255,255,255,0.55)'} /> : null}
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
            <Body {...bodyProps} style={tall || !scroll ? { flex: 1 } : { flexShrink: 1 }} contentContainerStyle={scroll ? [styles.body, contentStyle] : undefined}>
              {scroll ? children : <View style={[styles.body, { flex: 1 }, contentStyle]}>{children}</View>}
            </Body>
            {footer ? <View style={[styles.footer, { borderTopColor: p.hairline }]}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const GLASS_RADIUS = 34

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootSheet: { justifyContent: 'flex-end' },
  rootDialog: { justifyContent: 'center', alignItems: 'center', padding: space.xxl },
  panel: { overflow: 'hidden', flexShrink: 1 },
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
