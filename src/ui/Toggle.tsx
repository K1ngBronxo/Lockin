import React, { useEffect } from 'react'
import { Pressable, StyleSheet, Switch } from 'react-native'
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useTheme } from '../theme/useTheme'
import { haptic } from '../hooks/useHaptics'
import { SYSTEM_GLASS, useGlass } from './Glass'

const WIDTH = 60
const HEIGHT = 30
const KNOB = 36
const INSET = 2

/** Glass switch: Apple's own on iOS 26, a drawn one before that. */
export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const p = useTheme()
  const glass = useGlass()
  if (glass !== 'off' && !SYSTEM_GLASS) return <DrawnToggle value={value} onChange={onChange} />
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      trackColor={{ false: p.raised, true: p.accent }}
      // A custom thumb color would replace the system's glass knob.
      thumbColor={SYSTEM_GLASS ? undefined : value ? p.onAccent : p.textMuted}
      ios_backgroundColor={SYSTEM_GLASS ? undefined : p.raised}
      style={SYSTEM_GLASS ? styles.system : undefined}
    />
  )
}

function DrawnToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const p = useTheme()
  const reduceMotion = useReducedMotion()
  const on = useSharedValue(value ? 1 : 0)
  const press = useSharedValue(0)
  useEffect(() => {
    on.value = reduceMotion ? (value ? 1 : 0) : withSpring(value ? 1 : 0, { damping: 17, stiffness: 230, mass: 0.7 })
  }, [value, reduceMotion, on])

  const off = p.mode === 'dark' ? '#3A3A3E' : '#D9D9DC'
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [off, p.accent]) }))
  // While pressed the knob swells and turns to glass.
  const knob = useAnimatedStyle(() => ({
    backgroundColor: `rgba(255,255,255,${1 - press.value * 0.55})`,
    borderColor: `rgba(255,255,255,${press.value * 0.9})`,
    transform: [
      { translateX: on.value * (WIDTH - KNOB - INSET * 2) },
      { scaleX: 1 + press.value * 0.28 },
      { scaleY: 1 + press.value * 0.34 },
    ],
  }))
  return (
    <Pressable
      importantForAccessibility="no"
      accessible={false}
      hitSlop={8}
      onPressIn={() => {
        press.value = withTiming(1, { duration: 120 })
      }}
      onPressOut={() => {
        press.value = withSpring(0, { damping: 14, stiffness: 180 })
      }}
      onPress={() => {
        haptic('light')
        onChange(!value)
      }}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  // iOS 26 made the switch wider than the 51 points React Native assumes.
  system: { width: 63, height: 28 },
  track: { width: WIDTH, height: HEIGHT, borderRadius: HEIGHT / 2, padding: INSET },
  knob: {
    width: KNOB,
    height: HEIGHT - INSET * 2,
    borderRadius: HEIGHT / 2,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
})
