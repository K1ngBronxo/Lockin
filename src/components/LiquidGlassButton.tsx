import React, { useState } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { Canvas, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useLockinStore } from '../store/useLockinStore'

interface LiquidGlassButtonProps {
  label?: string
  sublabel?: string
  onPress: () => void
  disabled?: boolean
  variant?: 'dark' | 'glass' | 'fab'
  iconLeft?: React.ReactNode
  iconRight?: React.ReactNode
  style?: StyleProp<ViewStyle>
  height?: number
  borderRadius?: number
}

const PRESS_SPRING = { damping: 18, stiffness: 360, mass: 0.65 }

export function LiquidGlassButton({
  label,
  sublabel,
  onPress,
  disabled = false,
  variant = 'dark',
  iconLeft,
  iconRight,
  style,
  height = 50,
  borderRadius,
}: LiquidGlassButtonProps) {
  const palette = useLockinStore((s) => s.palette)
  const scale = useSharedValue(1)
  const [size, setSize] = useState({ width: 0, height })

  const radius = borderRadius ?? (variant === 'fab' ? height / 2 : 14)

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }))

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout
    if (width !== size.width || h !== size.height) {
      setSize({ width, height: h })
    }
  }

  const handlePressIn = () => {
    if (disabled) return
    scale.value = withSpring(0.965, PRESS_SPRING)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }

  const handlePressOut = () => {
    scale.value = withSpring(1, PRESS_SPRING)
  }

  const isDarkSurface = variant === 'dark' || variant === 'fab'
  const isAppDark = palette.mode === 'dark'

  // Specular gradient stops inspired by bilalgursen/liquid-glass
  const fillColors = isDarkSurface
    ? isAppDark && variant === 'dark'
      ? ['#FFFFFF', '#E6E6EC']
      : ['#2B2C32', '#121216']
    : isAppDark
      ? ['rgba(38, 38, 46, 0.88)', 'rgba(24, 24, 30, 0.78)']
      : ['rgba(255, 255, 255, 0.96)', 'rgba(241, 241, 245, 0.86)']

  const rimColors = isDarkSurface
    ? isAppDark && variant === 'dark'
      ? ['rgba(255,255,255,0.9)', 'rgba(200,200,210,0.4)']
      : ['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.06)']
    : isAppDark
      ? ['rgba(255,255,255,0.20)', 'rgba(255,255,255,0.05)']
      : ['rgba(255,255,255,0.98)', 'rgba(20,20,22,0.12)']

  const textColor = isDarkSurface
    ? isAppDark && variant === 'dark'
      ? '#141416'
      : '#FFFFFF'
    : palette.ink

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        disabled={disabled}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onLayout={handleLayout}
        style={[
          styles.base,
          {
            minHeight: height,
            borderRadius: radius,
            opacity: disabled ? 0.45 : 1,
          },
          variant === 'fab' ? { width: height, height, paddingHorizontal: 0 } : null,
        ]}
      >
        {size.width > 0 && size.height > 0 && (
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
            <RoundedRect x={0.5} y={0.5} width={size.width - 1} height={size.height - 1} r={radius}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, size.height)}
                colors={fillColors}
              />
            </RoundedRect>
            {/* Top specular glass refraction sheen */}
            <RoundedRect
              x={1.5}
              y={1.5}
              width={Math.max(0, size.width - 3)}
              height={Math.max(0, size.height * 0.42)}
              r={Math.max(2, radius - 1)}
            >
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, size.height * 0.42)}
                colors={
                  isDarkSurface
                    ? ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.0)']
                    : ['rgba(255,255,255,0.65)', 'rgba(255,255,255,0.0)']
                }
              />
            </RoundedRect>
            {/* Crisp hairline rim */}
            <RoundedRect
              x={0.75}
              y={0.75}
              width={size.width - 1.5}
              height={size.height - 1.5}
              r={radius}
              style="stroke"
              strokeWidth={1.1}
            >
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, size.height)}
                colors={rimColors}
              />
            </RoundedRect>
          </Canvas>
        )}

        <View style={styles.content}>
          {iconLeft}
          {label ? (
            <View style={styles.textWrap}>
              <Text
                numberOfLines={1}
                style={[styles.label, { color: textColor }]}
              >
                {label}
              </Text>
              {sublabel ? (
                <Text
                  numberOfLines={1}
                  style={[
                    styles.sublabel,
                    { color: isDarkSurface ? 'rgba(255,255,255,0.72)' : palette.inkMuted },
                  ]}
                >
                  {sublabel}
                </Text>
              ) : null}
            </View>
          ) : null}
          {iconRight}
        </View>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  base: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  textWrap: {
    alignItems: 'flex-start',
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  sublabel: {
    fontSize: 11,
    fontWeight: '400',
    marginTop: 1,
  },
})
