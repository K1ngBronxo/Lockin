import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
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
  Activity,
  ArrowDown,
  ArrowUp,
  Cpu,
  Gauge,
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
import { InstaboxControlCard } from '../components/InstaboxControlCard'
import {
  sshClient,
  type RunningAppProcess,
  type SpeedTestResult,
  type TelemetrySnapshot,
} from '../services/sshClient'
import { useLockinStore } from '../store/useLockinStore'

function MiniSparkline({ points, color, maxVal = 100 }: { points: number[]; color: string; maxVal?: number }) {
  const path = useMemo(() => {
    const p = Skia.Path.Make()
    const w = 104
    const h = 24
    const data = points.length >= 2 ? points : [4, 6, 5, 8]
    const peak = Math.max(maxVal, ...data, 1)
    data.forEach((val, idx) => {
      const x = (idx / Math.max(1, data.length - 1)) * w
      const y = h - (Math.max(0, val) / peak) * (h - 4) - 2
      if (idx === 0) p.moveTo(x, y)
      else p.lineTo(x, y)
    })
    return p
  }, [points, maxVal])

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
  const [cpuHistory, setCpuHistory] = useState<number[]>([10, 14, 12, 16, 13, 15, 14])
  const [netDownMbps, setNetDownMbps] = useState(0)
  const [netUpMbps, setNetUpMbps] = useState(0)
  const [netHistory, setNetHistory] = useState<number[]>([0.2, 0.5, 0.4, 0.8, 0.6, 1.1])
  const [speedTest, setSpeedTest] = useState<SpeedTestResult | null>(null)
  const [testingSpeed, setTestingSpeed] = useState(false)

  const [apps, setApps] = useState<RunningAppProcess[]>([])
  const [refreshing, setRefreshing] = useState(false)

  const prevNetRef = useRef<{ rx: number; tx: number; ts: number } | null>(null)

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

  const refreshTelemetry = useCallback(async () => {
    if (!session) return
    try {
      const tel = await sshClient.fetchTelemetry(session.sessionId)
      setTelemetry(tel)
      setCpuHistory((prev) => [...prev.slice(-17), tel.cpuPercent])

      const prev = prevNetRef.current
      if (prev && tel.timestampMs > prev.ts) {
        const dtSec = (tel.timestampMs - prev.ts) / 1000
        const rxDelta = Math.max(0, tel.rxBytes - prev.rx)
        const txDelta = Math.max(0, tel.txBytes - prev.tx)
        const downMbps = Number(((rxDelta * 8) / dtSec / 1_000_000).toFixed(2))
        const upMbps = Number(((txDelta * 8) / dtSec / 1_000_000).toFixed(2))
        setNetDownMbps(downMbps)
        setNetUpMbps(upMbps)
        setNetHistory((h) => [...h.slice(-17), downMbps + upMbps])
      }
      prevNetRef.current = { rx: tel.rxBytes, tx: tel.txBytes, ts: tel.timestampMs }
    } catch {
      // ignore transient SSH telemetry error
    }
  }, [session])

  const refreshApps = useCallback(async () => {
    if (!session) return
    try {
      const procs = await sshClient.fetchRunningApps(session.sessionId)
      setApps(procs)
    } catch {
      // ignore
    }
  }, [session])

  useEffect(() => {
    void refreshTelemetry()
    void refreshApps()
    const telTimer = setInterval(() => {
      void refreshTelemetry()
    }, 2500)
    const appTimer = setInterval(() => {
      void refreshApps()
    }, 7000)
    return () => {
      clearInterval(telTimer)
      clearInterval(appTimer)
    }
  }, [refreshTelemetry, refreshApps])

  const handleSpeedTest = async () => {
    if (!session || testingSpeed) return
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    setTestingSpeed(true)
    flashIslandMessage('Testing VPS speed...', 4000)
    try {
      const res = await sshClient.runSpeedTest(session.sessionId)
      setSpeedTest(res)
      flashIslandMessage(`VPS: ${res.downloadMbps} Mbps • ${res.pingMs}ms`, 2800)
    } catch (err) {
      Alert.alert('Speed test failed', err instanceof Error ? err.message : 'Unable to test speed.')
    } finally {
      setTestingSpeed(false)
    }
  }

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
              await refreshApps()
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
            void Promise.all([refreshTelemetry(), refreshApps()]).finally(() => setRefreshing(false))
          }}
          tintColor={palette.ink}
        />
      }
    >
      {/* Screen Header */}
      <Text style={[styles.pageTitle, { color: palette.ink }]}>Live &amp; Apps</Text>
      <Text style={[styles.pageSubtitle, { color: palette.inkMuted }]}>
        {session?.host ?? 'instabox.sh'} • {session?.latencyMs ?? 0}ms SSH latency
      </Text>

      {/* InstaBox Server Lifecycle Controls (Pause, Resume, Restart, Stop) */}
      <View style={{ marginTop: 14 }}>
        <InstaboxControlCard activeHost={session?.host} />
      </View>

      {/* Real-Time Compute & Internet Speed Analytics */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: palette.ink, marginTop: 0, marginBottom: 0 }]}>
          Real-Time Analytics
        </Text>
        <Pressable
          disabled={testingSpeed}
          onPress={() => void handleSpeedTest()}
          style={[
            styles.speedBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          {testingSpeed ? (
            <ActivityIndicator size="small" color={palette.ink} />
          ) : (
            <Gauge size={13} color={palette.ink} />
          )}
          <Text style={[styles.speedBtnText, { color: palette.ink }]}>
            {testingSpeed ? 'Testing...' : 'Speed Test'}
          </Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        {/* Live Internet Speed RX / TX + Sparkline */}
        <View style={[styles.metricRow, { borderBottomColor: palette.border }]}>
          <View style={{ flex: 1 }}>
            <View style={styles.metricLeft}>
              <Wifi size={15} color={palette.inkSecondary} />
              <Text style={[styles.metricText, { color: palette.ink }]}>Internet Speed</Text>
            </View>
            <View style={styles.speedMetricsRow}>
              <View style={styles.speedPill}>
                <ArrowDown size={12} color={palette.ink} />
                <Text style={[styles.speedValue, { color: palette.ink }]}>
                  {netDownMbps.toFixed(2)} Mbps
                </Text>
              </View>
              <View style={styles.speedPill}>
                <ArrowUp size={12} color={palette.inkSecondary} />
                <Text style={[styles.speedValue, { color: palette.inkSecondary }]}>
                  {netUpMbps.toFixed(2)} Mbps
                </Text>
              </View>
            </View>
            {speedTest ? (
              <Text style={[styles.subMetric, { color: palette.inkMuted }]}>
                Peak test: {speedTest.downloadMbps} Mbps • {speedTest.pingMs}ms ping
              </Text>
            ) : null}
          </View>
          <MiniSparkline points={netHistory} color={palette.ink} maxVal={5} />
        </View>

        {/* CPU + Load Average + Sparkline */}
        <View style={[styles.metricRow, { borderBottomColor: palette.border }]}>
          <View style={{ flex: 1 }}>
            <View style={styles.metricLeft}>
              <Cpu size={15} color={palette.inkSecondary} />
              <Text style={[styles.metricText, { color: palette.ink }]}>
                CPU: {telemetry?.cpuPercent ?? 0}% ({telemetry?.cpuCores ?? 1} vCPU)
              </Text>
            </View>
            <Text style={[styles.subMetric, { color: palette.inkMuted }]}>
              Load avg: {telemetry?.loadAvg ?? '0.00 0.00 0.00'}
            </Text>
          </View>
          <MiniSparkline points={cpuHistory} color={palette.ink} maxVal={100} />
        </View>

        {/* RAM */}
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

        {/* Disk */}
        <View style={[styles.metricRow, { borderBottomColor: palette.border }]}>
          <View style={styles.metricLeft}>
            <HardDrive size={15} color={palette.inkSecondary} />
            <Text style={[styles.metricText, { color: palette.ink }]}>
              Disk: {telemetry ? `${telemetry.diskSummary} (${telemetry.diskUsedPercent}%)` : 'Loading...'}
            </Text>
          </View>
          <View style={[styles.barTrack, { backgroundColor: palette.surfaceSubtle }]}>
            <View
              style={[
                styles.barFill,
                { width: `${telemetry?.diskUsedPercent ?? 0}%`, backgroundColor: palette.ink },
              ]}
            />
          </View>
        </View>

        {/* Uptime & Total Traffic */}
        <View style={styles.metricRowNoBorder}>
          <View style={styles.metricLeft}>
            <Activity size={15} color={palette.inkSecondary} />
            <Text style={[styles.metricText, { color: palette.ink }]}>
              Uptime: {telemetry?.uptime ?? 'active'} • {telemetry?.netLabel ?? '0 B total'}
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
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 8,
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
  speedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  speedBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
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
  },
  metricText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  subMetric: {
    fontSize: 11.5,
    marginTop: 3,
    marginLeft: 24,
  },
  speedMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    marginLeft: 24,
  },
  speedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  speedValue: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  barTrack: {
    width: 84,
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
