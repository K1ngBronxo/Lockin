import React, { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import * as Haptics from 'expo-haptics'
import LottieView from 'lottie-react-native'
import { ArrowUp, Check, FileCode2, Film, Package, Radio, Terminal, X } from 'lucide-react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import checkCompleteAnim from '../assets/lottie/check-complete.json'
import connectingPulseAnim from '../assets/lottie/connecting-pulse.json'
import { formatBytes } from '../services/sshClient'
import { useLockinStore } from '../store/useLockinStore'

function ProgressRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent))
  const trackPath = useMemo(() => {
    const p = Skia.Path.Make()
    p.addCircle(11, 11, 8.5)
    return p
  }, [])

  const arcPath = useMemo(() => {
    const p = Skia.Path.Make()
    const sweep = (clamped / 100) * 360
    p.addArc({ x: 2.5, y: 2.5, width: 17, height: 17 }, -90, Math.max(6, sweep))
    return p
  }, [clamped])

  return (
    <Canvas style={{ width: 22, height: 22 }}>
      <Path path={trackPath} style="stroke" strokeWidth={2.1} color="rgba(255,255,255,0.22)" />
      <Path path={arcPath} style="stroke" strokeWidth={2.3} strokeCap="round" color="#F5F5F7" />
    </Canvas>
  )
}

export function DynamicIsland() {
  const insets = useSafeAreaInsets()
  const palette = useLockinStore((s) => s.palette)
  const session = useLockinStore((s) => s.session)
  const connecting = useLockinStore((s) => s.connecting)
  const islandState = useLockinStore((s) => s.islandState)
  const setIslandState = useLockinStore((s) => s.setIslandState)
  const notchMode = useLockinStore((s) => s.notchMode)
  const islandBannerText = useLockinStore((s) => s.islandBannerText)
  const streamActive = useLockinStore((s) => s.streamActive)
  const transfers = useLockinStore((s) => s.transfers)
  const cancelAllTransfers = useLockinStore((s) => s.cancelAllTransfers)
  const clearFinishedTransfers = useLockinStore((s) => s.clearFinishedTransfers)

  const activeUpload = transfers.find((t) => t.status === 'uploading' || t.status === 'queued')
  const hasTransfers = transfers.length > 0

  const totalBytes = transfers.reduce((acc, t) => acc + t.totalBytes, 0)
  const totalSent = transfers.reduce((acc, t) => acc + t.bytesSent, 0)
  const overallPercent = totalBytes > 0 ? Math.round((totalSent / totalBytes) * 100) : 0
  const currentSpeed = activeUpload?.speedBytesPerSec ?? 0
  const remainingBytes = Math.max(0, totalBytes - totalSent)
  const etaSeconds = currentSpeed > 0 ? Math.max(1, Math.round(remainingBytes / currentSpeed)) : 0

  const effectiveState =
    islandState === 'expanded'
      ? 'expanded'
      : activeUpload || connecting || islandBannerText
        ? 'compact'
        : streamActive
          ? 'split'
          : 'idle'

  // Samsung A07 Infinity-U waterdrop selfie camera sits centered at top ~0..26dp.
  // In a07-notch mode, idle/compact/split pills hug the cutout with a 30dp center lens clearance,
  // while expanded cards always clear below the notch so text is never obscured.
  const hugNotch = notchMode === 'a07-notch' && effectiveState !== 'expanded'
  const topPadding = hugNotch ? 4 : Math.max(insets.top + 6, 12)

  const handleToggleExpand = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    if (effectiveState === 'expanded') {
      setIslandState(streamActive ? 'split' : 'idle')
    } else if (hasTransfers || session) {
      setIslandState('expanded')
    }
  }

  const getFileIcon = (name: string) => {
    const lower = name.toLowerCase()
    if (/\.(mp4|mov|mkv|webm)$/.test(lower)) return <Film size={15} color={palette.inkSecondary} />
    if (/\.(zip|tar|gz|apk)$/.test(lower)) return <Package size={15} color={palette.inkSecondary} />
    return <FileCode2 size={15} color={palette.inkSecondary} />
  }

  return (
    <View style={[styles.outerWrap, { paddingTop: topPadding }]} pointerEvents="box-none">
      {effectiveState === 'split' ? (
        /* Split State: Left host pill + center A07 notch clearance + right LIVE badge */
        <Animated.View
          layout={LinearTransition.springify().damping(22).stiffness(280)}
          style={styles.splitRow}
        >
          <Pressable
            onPress={handleToggleExpand}
            onLongPress={handleToggleExpand}
            style={[styles.pillDark, styles.splitMain, { backgroundColor: palette.islandBg }]}
          >
            <Terminal size={12} color={palette.islandInk} />
            <Text numberOfLines={1} style={[styles.pillText, { color: palette.islandInk }]}>
              {session ? session.host : 'instabox.sh'}
            </Text>
            {hugNotch ? <View style={styles.notchSpacer} /> : null}
            <Text style={[styles.pillMutedText, { color: palette.islandMuted }]}>
              {session ? `${session.latencyMs}ms` : 'idle'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleExpand}
            style={[styles.pillDark, styles.splitBadge, { backgroundColor: palette.islandBg }]}
          >
            <Radio size={12} color="#F5F5F7" />
            <Text style={[styles.pillText, { color: '#F5F5F7', fontSize: 11 }]}>LIVE</Text>
          </Pressable>
        </Animated.View>
      ) : effectiveState === 'expanded' ? (
        /* Expanded Activity Card (clears cleanly below Samsung A07 notch) */
        <Animated.View
          layout={LinearTransition.springify().damping(24).stiffness(260)}
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(120)}
          style={[
            styles.expandedCard,
            {
              backgroundColor: palette.card,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <View style={styles.expandedHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.expandedTitle, { color: palette.ink }]}>
                {hasTransfers
                  ? `Sending to ${session?.host ?? 'instabox.sh'} • ${transfers.length} ${transfers.length === 1 ? 'item' : 'items'}`
                  : `${session?.host ?? 'instabox.sh'} • active session`}
              </Text>
              <Text style={[styles.expandedSub, { color: palette.inkMuted }]}>
                {hasTransfers
                  ? `${overallPercent}% • ${formatBytes(totalSent)} / ${formatBytes(totalBytes)}${currentSpeed > 0 ? ` • ${formatBytes(currentSpeed)}/s • ${etaSeconds}s left` : ''}`
                  : `${session?.username ?? 'root'}@${session?.host ?? 'instabox.sh'}:${session?.port ?? 22} • ${session?.latencyMs ?? 0}ms latency`}
              </Text>
            </View>
            <Pressable
              onPress={() => setIslandState(streamActive ? 'split' : 'idle')}
              hitSlop={10}
              style={[styles.closeChip, { backgroundColor: palette.surfaceSubtle }]}
            >
              <X size={14} color={palette.ink} />
            </Pressable>
          </View>

          {hasTransfers ? (
            <>
              <View style={styles.transferList}>
                {transfers.slice(0, 4).map((item) => (
                  <View key={item.id} style={styles.transferRow}>
                    {getFileIcon(item.fileName)}
                    <View style={{ flex: 1 }}>
                      <View style={styles.transferTitleLine}>
                        <Text numberOfLines={1} style={[styles.transferName, { color: palette.ink }]}>
                          {item.fileName}
                        </Text>
                        <Text style={[styles.transferMeta, { color: palette.inkMuted }]}>
                          {item.status === 'uploading'
                            ? `${item.percent}%${item.speedBytesPerSec > 0 ? ` • ${formatBytes(item.speedBytesPerSec)}/s` : ''}`
                            : item.status === 'complete'
                              ? `Complete (${formatBytes(item.totalBytes)})`
                              : item.status === 'queued'
                                ? 'Queued'
                                : item.status === 'cancelled'
                                  ? 'Cancelled'
                                  : 'Failed'}
                        </Text>
                      </View>
                      {item.status === 'uploading' && (
                        <View style={[styles.progressTrack, { backgroundColor: palette.surfaceSubtle }]}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${item.percent}%`,
                                backgroundColor: palette.ink,
                              },
                            ]}
                          />
                        </View>
                      )}
                    </View>
                  </View>
                ))}
              </View>

              <View style={styles.expandedActions}>
                {activeUpload ? (
                  <Pressable
                    onPress={() => void cancelAllTransfers()}
                    style={[styles.smallBtn, { borderColor: palette.borderStrong }]}
                  >
                    <Text style={[styles.smallBtnText, { color: palette.ink }]}>Cancel All</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={clearFinishedTransfers}
                    style={[styles.smallBtn, { borderColor: palette.borderStrong }]}
                  >
                    <Text style={[styles.smallBtnText, { color: palette.ink }]}>Clear Queue</Text>
                  </Pressable>
                )}
              </View>
            </>
          ) : null}
        </Animated.View>
      ) : (
        /* Idle or Compact Pill adapted to Samsung A07 small center waterdrop camera notch */
        <Animated.View layout={LinearTransition.springify().damping(22).stiffness(280)}>
          <Pressable
            onPress={handleToggleExpand}
            onLongPress={handleToggleExpand}
            style={[
              styles.pillDark,
              effectiveState === 'compact' ? styles.pillCompact : styles.pillIdle,
              { backgroundColor: palette.islandBg },
            ]}
          >
            {connecting ? (
              <>
                <View style={styles.wingLeft}>
                  <LottieView
                    source={connectingPulseAnim}
                    autoPlay
                    loop
                    style={{ width: 18, height: 18 }}
                  />
                  <Text style={[styles.pillText, { color: palette.islandInk }]}>Locking in</Text>
                </View>
                {hugNotch ? <View style={styles.notchSpacer} /> : null}
                <View style={styles.wingRight}>
                  <Text style={[styles.pillMutedText, { color: palette.islandMuted }]}>SSH...</Text>
                </View>
              </>
            ) : activeUpload ? (
              <>
                <View style={styles.wingLeft}>
                  <ArrowUp size={13} color={palette.islandInk} />
                  <Text numberOfLines={1} style={[styles.pillText, { color: palette.islandInk, maxWidth: 112 }]}>
                    {activeUpload.fileName}
                  </Text>
                </View>
                {hugNotch ? <View style={styles.notchSpacer} /> : null}
                <View style={styles.wingRight}>
                  <Text style={[styles.pillText, { color: palette.islandInk, fontSize: 11.5 }]}>
                    {activeUpload.percent}%
                  </Text>
                  <ProgressRing percent={activeUpload.percent} />
                </View>
              </>
            ) : islandBannerText ? (
              <>
                <View style={styles.wingLeft}>
                  <LottieView
                    source={checkCompleteAnim}
                    autoPlay
                    loop={false}
                    style={{ width: 18, height: 18 }}
                  />
                  <Text numberOfLines={1} style={[styles.pillText, { color: palette.islandInk }]}>
                    {islandBannerText}
                  </Text>
                </View>
                {hugNotch ? <View style={styles.notchSpacer} /> : null}
                <View style={styles.wingRight}>
                  <Check size={13} color={palette.islandMuted} />
                </View>
              </>
            ) : (
              <>
                <View style={styles.wingLeft}>
                  <View style={styles.termBadge}>
                    <Terminal size={11} color={palette.islandInk} />
                  </View>
                  <Text numberOfLines={1} style={[styles.pillText, { color: palette.islandInk, maxWidth: 108 }]}>
                    {session ? session.host : 'instabox.sh'}
                  </Text>
                </View>
                {hugNotch ? <View style={styles.notchSpacer} /> : null}
                <View style={styles.wingRight}>
                  <Text style={[styles.pillMutedText, { color: palette.islandMuted }]}>
                    {session ? `${session.latencyMs}ms` : 'idle'}
                  </Text>
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: session ? '#F5F5F7' : 'rgba(255,255,255,0.35)' },
                    ]}
                  />
                </View>
              </>
            )}
          </Pressable>
        </Animated.View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  outerWrap: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 6,
    zIndex: 50,
  },
  pillDark: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 999,
    paddingHorizontal: 11,
    height: 32,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 8,
  },
  pillIdle: {
    minWidth: 224,
    maxWidth: '92%',
  },
  pillCompact: {
    minWidth: 256,
    maxWidth: '95%',
    height: 34,
  },
  wingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  wingRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  notchSpacer: {
    width: 30,
    height: 24,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splitMain: {
    paddingHorizontal: 12,
    gap: 6,
  },
  splitBadge: {
    paddingHorizontal: 11,
    gap: 5,
  },
  termBadge: {
    width: 20,
    height: 20,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  pillMutedText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  statusDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
  },
  expandedCard: {
    width: '100%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 10,
  },
  expandedHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  expandedTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  expandedSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeChip: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transferList: {
    marginTop: 14,
    gap: 11,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  transferTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  transferName: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  transferMeta: {
    fontSize: 11.5,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  expandedActions: {
    marginTop: 14,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  smallBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '500',
  },
})
