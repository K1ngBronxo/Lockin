import React, { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import { Canvas, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia'
import * as Haptics from 'expo-haptics'
import { Folder, LayoutGrid, Settings, Terminal } from 'lucide-react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLockinStore, type TabKey } from '../store/useLockinStore'

const TABS: Array<{ key: TabKey; label: string; icon: typeof Folder }> = [
  { key: 'files', label: 'Files', icon: Folder },
  { key: 'terminal', label: 'Terminal', icon: Terminal },
  { key: 'live', label: 'Live & Apps', icon: LayoutGrid },
  { key: 'settings', label: 'Settings', icon: Settings },
]

export function LiquidGlassBar() {
  const insets = useSafeAreaInsets()
  const palette = useLockinStore((s) => s.palette)
  const activeTab = useLockinStore((s) => s.activeTab)
  const setActiveTab = useLockinStore((s) => s.setActiveTab)

  const [barWidth, setBarWidth] = useState(0)
  const activeIdx = Math.max(0, TABS.findIndex((t) => t.key === activeTab))
  const lensX = useSharedValue(0)

  const itemWidth = barWidth > 0 ? (barWidth - 12) / TABS.length : 0

  useEffect(() => {
    if (itemWidth > 0) {
      lensX.value = withSpring(activeIdx * itemWidth, {
        damping: 22,
        stiffness: 280,
        mass: 0.75,
      })
    }
  }, [activeIdx, itemWidth, lensX])

  const lensStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lensX.value }],
  }))

  const handleLayout = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width)
  }

  const isDark = palette.mode === 'dark'

  return (
    <View
      style={[
        styles.wrapper,
        {
          paddingBottom: Math.max(insets.bottom, 10),
        },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.barContainer} onLayout={handleLayout}>
        {barWidth > 0 && (
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
            <RoundedRect x={0.5} y={0.5} width={barWidth - 1} height={62} r={24}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, 62)}
                colors={
                  isDark
                    ? ['rgba(28, 28, 34, 0.94)', 'rgba(18, 18, 22, 0.96)']
                    : ['rgba(255, 255, 255, 0.95)', 'rgba(244, 244, 248, 0.92)']
                }
              />
            </RoundedRect>
            <RoundedRect
              x={0.75}
              y={0.75}
              width={barWidth - 1.5}
              height={61.5}
              r={24}
              style="stroke"
              strokeWidth={1}
            >
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, 62)}
                colors={
                  isDark
                    ? ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.05)']
                    : ['rgba(255,255,255,1)', 'rgba(20,20,22,0.10)']
                }
              />
            </RoundedRect>
          </Canvas>
        )}

        {/* Gliding Glass Selection Lens */}
        {itemWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeLens,
              lensStyle,
              {
                width: itemWidth,
                backgroundColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(20,20,22,0.07)',
                borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(20,20,22,0.08)',
              },
            ]}
          />
        )}

        <View style={styles.tabRow}>
          {TABS.map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.key
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  if (!active) {
                    void Haptics.selectionAsync()
                    setActiveTab(tab.key)
                  }
                }}
                style={styles.tabItem}
              >
                <Icon
                  size={19}
                  strokeWidth={active ? 2.2 : 1.7}
                  color={active ? palette.ink : palette.inkMuted}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    {
                      color: active ? palette.ink : palette.inkMuted,
                      fontWeight: active ? '600' : '500',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  barContainer: {
    height: 63,
    borderRadius: 24,
    justifyContent: 'center',
    paddingHorizontal: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 8,
  },
  activeLens: {
    position: 'absolute',
    left: 6,
    top: 6,
    height: 51,
    borderRadius: 18,
    borderWidth: 1,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: '100%',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: '100%',
  },
  tabLabel: {
    fontSize: 11,
    letterSpacing: -0.1,
  },
})
