import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import * as Haptics from 'expo-haptics'
import {
  Cpu,
  HardDrive,
  Maximize2,
  MemoryStick,
  MousePointerClick,
  Pause,
  Play,
  Radio,
  Wifi,
  X,
} from 'lucide-react-native'
import { WebView } from 'react-native-webview'
import {
  sshClient,
  type RunningAppProcess,
  type TelemetrySnapshot,
} from '../services/sshClient'
import { useLockinStore } from '../store/useLockinStore'

function CpuSparkline({ points, color }: { points: number[]; color: string }) {
  const path = useMemo(() => {
    const p = Skia.Path.Make()
    const w = 104
    const h = 24
    const data = points.length >= 2 ? points : [10, 12, 11, 14]
    data.forEach((val, idx) => {
      const x = (idx / Math.max(1, data.length - 1)) * w
      const y = h - (Math.max(0, Math.min(100, val)) / 100) * (h - 4) - 2
      if (idx === 0) p.moveTo(x, y)
      else p.lineTo(x, y)
    })
    return p
  }, [points])

  return (
    <Canvas style={{ width: 104, height: 24 }}>
      <Path path={path} style="stroke" strokeWidth={1.8} strokeCap="round" strokeJoin="round" color={color} />
    </Canvas>
  )
}

export function LiveComputeScreen() {
  const palette = useLockinStore((s) => s.palette)
  const session = useLockinStore((s) => s.session)
  const streamPort = useLockinStore((s) => s.streamPort)
  const streamActive = useLockinStore((s) => s.streamActive)
  const setStreamActive = useLockinStore((s) => s.setStreamActive)
  const flashIslandMessage = useLockinStore((s) => s.flashIslandMessage)

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null)
  const [cpuHistory, setCpuHistory] = useState<number[]>([12, 15, 13, 18, 14, 16, 14])
  const [apps, setApps] = useState<RunningAppProcess[]>([])
  const [refreshing, setRefreshing] = useState(false)

  // Live Compute / Screen Stream over SSH local port forwarding
  const [streamLocalPort, setStreamLocalPort] = useState<number | null>(null)
  const [streamPaused, setStreamPaused] = useState(false)
  const [pointerTouch, setPointerTouch] = useState(true)
  const [fullScreenStream, setFullScreenStream] = useState(false)

  // Web Preview modal for any running app port
  const [previewModal, setPreviewModal] = useState<null | {
    title: string
    remotePort: number
    localPort: number
  }>(null)

  const refreshAll = useCallback(async () => {
    if (!session) return
    try {
      const [tel, procs] = await Promise.all([
        sshClient.fetchTelemetry(session.sessionId),
        sshClient.fetchRunningApps(session.sessionId),
      ])
      setTelemetry(tel)
      setCpuHistory((prev) => [...prev.slice(-17), tel.cpuPercent])
      setApps(procs)
    } catch {
      // ignore transient SSH telemetry read error
    }
  }, [session])

  useEffect(() => {
    void refreshAll()
    const timer = setInterval(() => {
      void refreshAll()
    }, 5000)
    return () => clearInterval(timer)
  }, [refreshAll])

  const handleToggleStream = async () => {
    if (!session) return
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)

    if (streamActive && streamLocalPort) {
      await sshClient.stopPortForward(session.sessionId, streamLocalPort)
      setStreamLocalPort(null)
      setStreamActive(false)
      setStreamPaused(false)
      return
    }

    try {
      const localPort = await sshClient.startPortForward(session.sessionId, streamPort)
      setStreamLocalPort(localPort)
      setStreamActive(true)
      setStreamPaused(false)
      flashIslandMessage(`Streaming :${streamPort}`, 2000)
    } catch (err) {
      Alert.alert(
        'Live stream error',
        err instanceof Error ? err.message : `Could not tunnel port ${streamPort} over SSH.`,
      )
    }
  }

  const handleOpenAppPreview = async (proc: RunningAppProcess) => {
    if (!session || proc.ports.length === 0) return
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    const remotePort = proc.ports[0]
    try {
      const localPort = await sshClient.startPortForward(session.sessionId, remotePort)
      setPreviewModal({
        title: `${proc.command} (:${remotePort})`,
        remotePort,
        localPort,
      })
    } catch (err) {
      Alert.alert('Preview error', err instanceof Error ? err.message : 'Unable to forward port.')
    }
  }

  const closePreviewModal = async () => {
    if (session && previewModal) {
      await sshClient.stopPortForward(session.sessionId, previewModal.localPort)
    }
    setPreviewModal(null)
  }

  const handleKillProcess = (proc: RunningAppProcess) => {
    if (!session) return
    Alert.alert(`Stop process ${proc.pid}?`, proc.command, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Kill',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await sshClient.killProcess(session.sessionId, proc.pid)
              flashIslandMessage(`Stopped PID ${proc.pid}`)
              await refreshAll()
            } catch (err) {
              Alert.alert('Kill failed', err instanceof Error ? err.message : 'Could not stop process.')
            }
          })()
        },
      },
    ])
  }

  const streamUrl = streamLocalPort ? `http://127.0.0.1:${streamLocalPort}` : null

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bg }}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true)
            void refreshAll().finally(() => setRefreshing(false))
          }}
          tintColor={palette.ink}
        />
      }
    >
      {/* Screen Header (matches 03-live-and-apps.jpg) */}
      <Text style={[styles.pageTitle, { color: palette.ink }]}>Live &amp; Apps</Text>
      <Text style={[styles.pageSubtitle, { color: palette.inkMuted }]}>
        {session?.host ?? 'instabox.sh'} • active session
      </Text>

      {/* Live Compute Telemetry Card */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Live Compute Telemetry</Text>
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={[styles.metricRow, { borderBottomColor: palette.border }]}>
          <View style={styles.metricLeft}>
            <Cpu size={15} color={palette.inkSecondary} />
            <Text style={[styles.metricText, { color: palette.ink }]}>
              CPU: {telemetry?.cpuPercent ?? 0}%
            </Text>
          </View>
          <CpuSparkline points={cpuHistory} color={palette.ink} />
        </View>

        <View style={[styles.metricRow, { borderBottomColor: palette.border }]}>
          <View style={styles.metricLeft}>
            <MemoryStick size={15} color={palette.inkSecondary} />
            <Text style={[styles.metricText, { color: palette.ink }]}>
              RAM: {telemetry ? `${telemetry.ramUsedGb} / ${telemetry.ramTotalGb} GB (${telemetry.ramPercent}%)` : 'Loading...'}
            </Text>
          </View>
          <View style={[styles.barTrack, { backgroundColor: palette.surfaceSubtle }]}>
            <View
              style={[
                styles.barFill,
                { width: `${telemetry?.ramPercent ?? 0}%`, backgroundColor: palette.ink },
              ]}
            />
          </View>
        </View>

        <View style={[styles.metricRow, { borderBottomColor: palette.border }]}>
          <View style={styles.metricLeft}>
            <HardDrive size={15} color={palette.inkSecondary} />
            <Text style={[styles.metricText, { color: palette.ink }]}>
              Disk: {telemetry ? `${telemetry.diskSummary} (${telemetry.diskUsedPercent}%)` : 'Loading...'}
            </Text>
          </View>
        </View>

        <View style={styles.metricRowNoBorder}>
          <View style={styles.metricLeft}>
            <Wifi size={15} color={palette.inkSecondary} />
            <Text style={[styles.metricText, { color: palette.ink }]}>
              Net: {telemetry?.netLabel ?? '0.0 MB'} • Uptime: {telemetry?.uptime ?? 'active'}
            </Text>
          </View>
        </View>
      </View>

      {/* Live Compute / Screen Stream Card */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Live Compute / Screen Stream</Text>
      <View
        style={[
          styles.streamCard,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.streamHeader}>
          <Text style={[styles.streamMeta, { color: palette.inkSecondary }]}>
            Live Compute Stream • Port {streamPort} (X11 / noVNC)
          </Text>
          <Pressable
            onPress={() => void handleToggleStream()}
            style={[
              styles.streamToggleBtn,
              {
                backgroundColor: streamActive ? palette.ink : palette.surfaceSubtle,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <Radio size={12} color={streamActive ? palette.bg : palette.ink} />
            <Text style={[styles.streamToggleText, { color: streamActive ? palette.bg : palette.ink }]}>
              {streamActive ? 'Disconnect' : 'Start Stream'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.streamViewport}>
          {streamActive && streamUrl && !streamPaused ? (
            <WebView
              source={{ uri: streamUrl }}
              style={{ flex: 1, backgroundColor: '#0E0E11' }}
              scrollEnabled={pointerTouch}
              pointerEvents={pointerTouch ? 'auto' : 'none'}
            />
          ) : (
            <View style={styles.streamPlaceholder}>
              <Radio size={22} color="#8E8E9B" />
              <Text style={styles.streamPlaceholderTitle}>
                {streamPaused
                  ? 'Stream Paused'
                  : `SSH Tunnel Ready (127.0.0.1:${streamPort})`}
              </Text>
              <Text style={styles.streamPlaceholderSub}>
                Tap Start Stream to tunnel noVNC, X11, or MJPEG output over SSH
              </Text>
            </View>
          )}

          {/* Floating Frosted Glass Controls (matches 03-live-and-apps.jpg) */}
          <View style={styles.streamControls}>
            <Pressable
              disabled={!streamActive}
              onPress={() => setStreamPaused((p) => !p)}
              style={[styles.streamChip, !streamActive && { opacity: 0.45 }]}
            >
              {streamPaused ? <Play size={13} color="#141416" /> : <Pause size={13} color="#141416" />}
              <Text style={styles.streamChipText}>{streamPaused ? 'Resume' : 'Pause'}</Text>
            </Pressable>

            <Pressable
              disabled={!streamActive}
              onPress={() => setFullScreenStream(true)}
              style={[styles.streamChip, !streamActive && { opacity: 0.45 }]}
            >
              <Maximize2 size={13} color="#141416" />
              <Text style={styles.streamChipText}>Full Screen</Text>
            </Pressable>

            <Pressable
              onPress={() => setPointerTouch((v) => !v)}
              style={[styles.streamChip, !pointerTouch && { opacity: 0.6 }]}
            >
              <MousePointerClick size={13} color="#141416" />
              <Text style={styles.streamChipText}>Pointer Touch</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Running Apps & Processes (No Docker) */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Running Apps &amp; Processes</Text>
      <Text style={[styles.sectionSub, { color: palette.inkMuted }]}>
        Active Apps &amp; Listening Ports
      </Text>

      <View style={{ gap: 10, marginTop: 8 }}>
        {apps.length === 0 ? (
          <View
            style={[
              styles.appCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.appMeta, { color: palette.inkMuted }]}>
              Pull down to refresh active processes and listening ports.
            </Text>
          </View>
        ) : (
          apps.map((proc) => (
            <View
              key={proc.pid}
              style={[
                styles.appCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.appName, { color: palette.ink }]}>
                  {proc.command}
                </Text>
                <Text numberOfLines={1} style={[styles.appMeta, { color: palette.inkMuted }]}>
                  {proc.ports.length > 0 ? `Port ${proc.ports.join(', ')} • ` : `PID ${proc.pid} • `}
                  {proc.status} • CPU {proc.cpuPercent}% • RAM {proc.ramMb}MB
                </Text>
              </View>

              <View style={styles.appActions}>
                {proc.ports.length > 0 && (
                  <Pressable
                    onPress={() => void handleOpenAppPreview(proc)}
                    style={[styles.actionBtn, { borderColor: palette.borderStrong }]}
                  >
                    <Text style={[styles.actionBtnText, { color: palette.ink }]}>Open Preview</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => handleKillProcess(proc)}
                  style={[styles.actionBtn, { borderColor: palette.borderStrong }]}
                >
                  <Text style={[styles.actionBtnText, { color: palette.ink }]}>Kill</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Full Screen Live Stream Modal */}
      <Modal
        visible={fullScreenStream}
        animationType="fade"
        onRequestClose={() => setFullScreenStream(false)}
      >
        <View style={styles.fullStreamRoot}>
          <View style={styles.fullStreamBar}>
            <Text style={styles.fullStreamTitle}>
              {session?.host} • Live Stream (:{streamPort})
            </Text>
            <Pressable onPress={() => setFullScreenStream(false)} style={{ padding: 6 }}>
              <X size={18} color="#F5F5F7" />
            </Pressable>
          </View>
          {streamUrl ? <WebView source={{ uri: streamUrl }} style={{ flex: 1 }} /> : null}
        </View>
      </Modal>

      {/* Port-Forwarded App Web Preview Modal */}
      <Modal
        visible={Boolean(previewModal)}
        animationType="slide"
        onRequestClose={() => void closePreviewModal()}
      >
        <View style={styles.fullStreamRoot}>
          <View style={styles.fullStreamBar}>
            <Text numberOfLines={1} style={styles.fullStreamTitle}>
              {previewModal?.title}
            </Text>
            <Pressable onPress={() => void closePreviewModal()} style={{ padding: 6 }}>
              <X size={18} color="#F5F5F7" />
            </Pressable>
          </View>
          {previewModal ? (
            <WebView
              source={{ uri: `http://127.0.0.1:${previewModal.localPort}` }}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </Modal>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: 18,
    marginBottom: 8,
  },
  sectionSub: {
    fontSize: 12.5,
    marginTop: -4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  metricRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  metricLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  metricText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  barTrack: {
    width: 90,
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
  },
  streamCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  streamHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  streamMeta: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  streamToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  streamToggleText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  streamViewport: {
    height: 196,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0E0E11',
  },
  streamPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 34,
    gap: 6,
  },
  streamPlaceholderTitle: {
    color: '#F5F5F7',
    fontSize: 13.5,
    fontWeight: '600',
  },
  streamPlaceholderSub: {
    color: '#8E8E9B',
    fontSize: 11.5,
    textAlign: 'center',
  },
  streamControls: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 7,
  },
  streamChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(247, 247, 248, 0.90)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  streamChipText: {
    color: '#141416',
    fontSize: 11.5,
    fontWeight: '600',
  },
  appCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  appName: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  appMeta: {
    fontSize: 11.5,
    marginTop: 2,
  },
  appActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  fullStreamRoot: {
    flex: 1,
    backgroundColor: '#0E0E11',
    paddingTop: 34,
  },
  fullStreamBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  fullStreamTitle: {
    color: '#F5F5F7',
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
})
