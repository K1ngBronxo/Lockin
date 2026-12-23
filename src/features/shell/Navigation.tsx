import React, { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Activity, FolderClosed, LogOut, Settings2, SquareTerminal } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { layout, radius, space } from '../../theme/tokens'
import { useLockinStore, type TabKey } from '../../store/useLockinStore'
import { latencyState } from '../../services/format'
import { haptic } from '../../hooks/useHaptics'
import { useFloatingBarOffset } from '../../hooks/useBottomSpace'
import { useKeyboardInset } from '../../hooks/useKeyboardInset'
import { Glass, useGlass, Led, T, type IconType } from '../../ui'
import { Wordmark } from './Wordmark'

export const TABS: Array<{ key: TabKey; label: string; icon: IconType }> = [
  { key: 'files', label: 'Files', icon: FolderClosed },
  { key: 'terminal', label: 'Terminal', icon: SquareTerminal },
  { key: 'monitor', label: 'Monitor', icon: Activity },
  { key: 'settings', label: 'Settings', icon: Settings2 },
]

function useNav() {
  const activeTab = useLockinStore((s) => s.activeTab)
  const setActiveTab = useLockinStore((s) => s.setActiveTab)
  const transfers = useLockinStore((s) => s.transfers)
  const uploading = transfers.some((t) => t.status === 'uploading' || t.status === 'queued')
  const go = (k: TabKey) => {
    if (k !== activeTab) haptic('select')
    setActiveTab(k)
  }
  return { activeTab, go, uploading }
}

export function BottomBar() {
  const p = useTheme()
  const insets = useSafeAreaInsets()
  const { activeTab, go, uploading } = useNav()
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bottom,
        { backgroundColor: p.sunken, borderTopColor: p.hairline, paddingBottom: insets.bottom, height: layout.bottomBarHeight + insets.bottom },
      ]}
    >
      {TABS.map((t) => {
        const active = t.key === activeTab
        const Icon = t.icon
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: active }}
            onPress={() => go(t.key)}
            style={styles.bottomItem}
          >
            <View style={[styles.bottomPill, active && { backgroundColor: p.raised }]}>
              <Icon size={20} color={active ? p.text : p.textMuted} strokeWidth={1.75} />
              {t.key === 'files' && uploading ? <View style={[styles.badge, { backgroundColor: p.accent, borderColor: p.sunken }]} /> : null}
            </View>
            <T variant="meta" weight={active ? 'medium' : 'regular'} tone={active ? 'primary' : 'muted'}>
              {t.label}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

const BAR_PAD = 6

/** iPhone tab bar: a glass capsule. The accent slides to the selected tab. */
export function FloatingBar() {
  const p = useTheme()
  const offset = useFloatingBarOffset()
  const keyboard = useKeyboardInset()
  const reduceMotion = useReducedMotion()
  const glass = useGlass() !== 'off'
  const { activeTab, go, uploading } = useNav()
  const [width, setWidth] = useState(0)
  const index = TABS.findIndex((t) => t.key === activeTab)
  const item = Math.max(0, (width - BAR_PAD * 2) / TABS.length)
  const x = useSharedValue(0)
  const placed = useRef(false)

  useEffect(() => {
    const target = index * item
    // No slide on first layout, only between tabs.
    x.value = reduceMotion || !placed.current ? target : withSpring(target, { damping: 20, stiffness: 220, mass: 0.7 })
    if (item) placed.current = true
  }, [index, item, reduceMotion, x])
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))

  if (keyboard > 0) return null
  return (
    <View style={[styles.floatWrap, { bottom: offset, shadowOpacity: p.mode === 'dark' ? 0.45 : 0.14 }]} pointerEvents="box-none">
      <View
        accessibilityRole="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2)}
        style={[styles.float, !glass && { backgroundColor: p.card, borderColor: p.hairlineStrong }]}
      >
        <Glass radius={layout.floatingBarHeight / 2} />
        <Animated.View style={[styles.floatPill, { width: item, backgroundColor: p.accentSoft }, slide]} />
        {TABS.map((t) => {
          const active = t.key === activeTab
          const Icon = t.icon
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
              onPress={() => go(t.key)}
              style={styles.floatItem}
            >
              <View>
                <Icon size={21} color={active ? p.accentInk : p.textSecondary} strokeWidth={active ? 2 : 1.75} />
                {t.key === 'files' && uploading ? <View style={[styles.floatBadge, { backgroundColor: p.accent }]} /> : null}
              </View>
              <T variant="meta" weight="medium" style={{ fontSize: 11, lineHeight: 14, color: active ? p.accentInk : p.textSecondary }}>
                {t.label}
              </T>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function Rail() {
  const p = useTheme()
  const insets = useSafeAreaInsets()
  const { activeTab, go, uploading } = useNav()
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.rail,
        { width: layout.railWidth + insets.left, backgroundColor: p.sunken, borderRightColor: p.hairline, paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.lg, paddingLeft: insets.left },
      ]}
    >
      <Wordmark compact />
      <View style={{ gap: space.md, marginTop: space.x3 }}>
        {TABS.map((t) => {
          const active = t.key === activeTab
          const Icon = t.icon
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
              onPress={() => go(t.key)}
              style={styles.railItem}
            >
              <View style={[styles.railPill, active && { backgroundColor: p.raised }]}>
                <Icon size={20} color={active ? p.text : p.textMuted} strokeWidth={1.75} />
                {t.key === 'files' && uploading ? <View style={[styles.badge, { backgroundColor: p.accent, borderColor: p.sunken }]} /> : null}
              </View>
              <T variant="meta" weight={active ? 'medium' : 'regular'} tone={active ? 'primary' : 'muted'}>
                {t.label}
              </T>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function Sidebar() {
  const p = useTheme()
  const insets = useSafeAreaInsets()
  const { activeTab, go, uploading } = useNav()
  const session = useLockinStore((s) => s.session)
  const disconnect = useLockinStore((s) => s.disconnect)
  const setActivityOpen = useLockinStore((s) => s.setActivityOpen)

  return (
    <View
      style={[
        styles.sidebar,
        { width: layout.sidebarWidth + insets.left, backgroundColor: p.sunken, borderRightColor: p.hairline, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.lg, paddingLeft: insets.left + space.md },
      ]}
    >
      <View style={{ paddingHorizontal: space.sm }}>
        <Wordmark />
      </View>

      {session ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open activity"
          onPress={() => setActivityOpen(true)}
          style={({ pressed }) => [styles.sessionBlock, { borderColor: p.hairline, backgroundColor: pressed ? p.raised : p.card }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Led state={latencyState(session.latencyMs)} />
            <T variant="caption" weight="medium" numberOfLines={1} style={{ flex: 1 }}>
              {session.host}
            </T>
          </View>
          <T variant="meta" mono tone="muted" numberOfLines={1}>
            {session.username} · :{session.port} · {session.latencyMs > 0 ? `${session.latencyMs} ms` : '— ms'}
          </T>
        </Pressable>
      ) : null}

      <T variant="meta" tone="muted" style={{ marginTop: space.xxl, marginBottom: space.sm, paddingHorizontal: space.sm }}>
        Workspace
      </T>
      <View style={{ gap: 2 }} accessibilityRole="tablist">
        {TABS.map((t) => {
          const active = t.key === activeTab
          const Icon = t.icon
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
              onPress={() => go(t.key)}
              style={({ pressed }) => [
                styles.sideItem,
                { backgroundColor: active ? p.raised : pressed ? p.raised : 'transparent', borderColor: active ? p.hairline : 'transparent' },
              ]}
            >
              <Icon size={18} color={active ? p.text : p.textMuted} strokeWidth={1.75} />
              <T variant="label" weight={active ? 'medium' : 'regular'} tone={active ? 'primary' : 'secondary'} style={{ flex: 1 }}>
                {t.label}
              </T>
              {t.key === 'files' && uploading ? <Led state="busy" size={6} /> : null}
            </Pressable>
          )
        })}
      </View>

      <View style={{ flex: 1 }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Disconnect"
        onPress={() => void disconnect()}
        style={({ pressed }) => [styles.sideItem, { backgroundColor: pressed ? p.raised : 'transparent', borderColor: 'transparent' }]}
      >
        <LogOut size={18} color={p.textMuted} strokeWidth={1.75} />
        <T variant="label" tone="secondary">
          Disconnect
        </T>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  floatWrap: { position: 'absolute', left: 20, right: 20, borderRadius: 32, shadowColor: '#000', shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  float: { height: layout.floatingBarHeight, borderRadius: 32, borderWidth: 1, borderColor: 'transparent', flexDirection: 'row', padding: BAR_PAD - 1 },
  floatPill: { position: 'absolute', left: BAR_PAD - 1, top: BAR_PAD - 1, bottom: BAR_PAD - 1, borderRadius: 26 },
  floatItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  floatBadge: { position: 'absolute', top: -2, right: -5, width: 7, height: 7, borderRadius: 2 },
  bottom: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  bottomItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  bottomPill: { width: 56, height: 32, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 14, width: 8, height: 8, borderRadius: 2, borderWidth: 1.5 },
  rail: { alignItems: 'center', borderRightWidth: StyleSheet.hairlineWidth },
  railItem: { alignItems: 'center', gap: space.xs, width: layout.railWidth },
  railPill: { width: 56, height: 32, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  sidebar: { borderRightWidth: StyleSheet.hairlineWidth, paddingRight: space.md },
  sessionBlock: { marginTop: space.xl, borderWidth: 1, borderRadius: radius.control + 2, padding: space.md, gap: space.xs },
  sideItem: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.control - 2,
    borderWidth: 1,
  },
})
