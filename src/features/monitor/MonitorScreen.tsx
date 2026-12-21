import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, RefreshControl, StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { ExternalLink, Gauge, Maximize2, MonitorPlay, MonitorStop, RefreshCw, Square, Unplug } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'
import { radius, space } from '../../theme/tokens'
import { useLockinStore } from '../../store/useLockinStore'
import {
  formatBytes,
  sshClient,
  type RunningAppProcess,
  type SpeedTestResult,
  type TelemetrySnapshot,
} from '../../services/sshClient'
import { formatRelativeTime } from '../../services/format'
import { haptic } from '../../hooks/useHaptics'
import { Button, Card, Divider, EmptyState, Grid, IconButton, Led, ProgressBar, ScreenScroll, Section, Sheet, Stat, T, ToggleRow } from '../../ui'
import { InstaboxPanel } from '../connect/InstaboxPanel'
import { TraceChart } from './TraceChart'

const HISTORY = 60

function Legend({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ width: 12, height: 2, borderRadius: 1, backgroundColor: color }} />
      <T variant="caption" tone="secondary">
        {label}
      </T>
      <T variant="caption" mono>
        {value}
      </T>
    </View>
  )
}

export function MonitorScreen({ active }: { active: boolean }) {
  const p = useTheme()
  const { size, columns } = useLayout()
  const session = useLockinStore((s) => s.session)
  const sessionId = session?.sessionId
  const streamPort = useLockinStore((s) => s.prefs.streamPort)
  const streamLocalPort = useLockinStore((s) => s.streamLocalPort)
  const setStreamLocalPort = useLockinStore((s) => s.setStreamLocalPort)
  const notify = useLockinStore((s) => s.notify)
  const instaboxToken = useLockinStore((s) => s.instaboxToken)

  const [tel, setTel] = useState<TelemetrySnapshot | null>(null)
  const [cpu, setCpu] = useState<number[]>([])
  const [ram, setRam] = useState<number[]>([])
  const [down, setDown] = useState(0)
  const [up, setUp] = useState(0)
  const [apps, setApps] = useState<RunningAppProcess[]>([])
  const [appsLoaded, setAppsLoaded] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [speed, setSpeed] = useState<SpeedTestResult | null>(null)
  const [testing, setTesting] = useState(false)
  const [streamFull, setStreamFull] = useState(false)
  const [touch, setTouch] = useState(true)
  const [preview, setPreview] = useState<null | { title: string; remotePort: number; localPort: number }>(null)
  const prevNet = useRef<{ rx: number; tx: number; ts: number } | null>(null)

  // Reset history when the session changes
  useEffect(() => {
    setTel(null)
    setCpu([])
    setRam([])
    setApps([])
    setAppsLoaded(false)
    setSpeed(null)
    prevNet.current = null
  }, [sessionId])

  const pollTelemetry = useCallback(async () => {
    if (!sessionId) return
    try {
      const t = await sshClient.fetchTelemetry(sessionId)
      setTel(t)
      setCpu((h) => [...h, t.cpuPercent].slice(-HISTORY))
      setRam((h) => [...h, t.ramPercent].slice(-HISTORY))
      const prev = prevNet.current
      if (prev && t.timestampMs > prev.ts) {
        const dt = (t.timestampMs - prev.ts) / 1000
        setDown(Number(((Math.max(0, t.rxBytes - prev.rx) * 8) / dt / 1e6).toFixed(2)))
        setUp(Number(((Math.max(0, t.txBytes - prev.tx) * 8) / dt / 1e6).toFixed(2)))
      }
      prevNet.current = { rx: t.rxBytes, tx: t.txBytes, ts: t.timestampMs }
    } catch {
      // transient
    }
  }, [sessionId])

  const pollApps = useCallback(async () => {
    if (!sessionId) return
    try {
      setApps(await sshClient.fetchRunningApps(sessionId))
    } catch {
      // transient
    } finally {
      setAppsLoaded(true)
    }
  }, [sessionId])

  // Poll only while this tab is on screen
  useEffect(() => {
    if (!active || !sessionId) return
    void pollTelemetry()
    void pollApps()
    const a = setInterval(() => void pollTelemetry(), 2500)
    const b = setInterval(() => void pollApps(), 8000)
    return () => {
      clearInterval(a)
      clearInterval(b)
    }
  }, [active, sessionId, pollTelemetry, pollApps])

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([pollTelemetry(), pollApps()])
    setRefreshing(false)
  }

  const runSpeed = async () => {
    if (!sessionId || testing) return
    haptic('light')
    setTesting(true)
    useLockinStore.getState().setProgressNotice('Measuring server bandwidth')
    try {
      const r = await sshClient.runSpeedTest(sessionId)
      setSpeed(r)
      notify(`Server download ${r.downloadMbps} Mbps, ${r.pingMs} ms connect`, 'positive', 3000)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Speed test failed', 'negative', 3600)
    } finally {
      setTesting(false)
    }
  }

  const toggleStream = async () => {
    if (!sessionId) return
    haptic('light')
    if (streamLocalPort) {
      await sshClient.stopPortForward(sessionId, streamLocalPort).catch(() => {})
      setStreamLocalPort(null)
      setStreamFull(false)
      notify('Screen tunnel closed')
      return
    }
    try {
      const local = await sshClient.startPortForward(sessionId, streamPort)
      setStreamLocalPort(local)
      notify(`Tunnel open to port ${streamPort}`, 'positive')
    } catch (err) {
      Alert.alert('Could not open tunnel', err instanceof Error ? err.message : `Nothing reachable on port ${streamPort}`)
    }
  }

  const openPreview = async (proc: RunningAppProcess) => {
    if (!sessionId || !proc.ports.length) return
    const remotePort = proc.ports[0]
    try {
      const localPort = await sshClient.startPortForward(sessionId, remotePort)
      setPreview({ title: proc.command, remotePort, localPort })
    } catch (err) {
      Alert.alert('Could not open preview', err instanceof Error ? err.message : 'Port forward failed')
    }
  }

  const closePreview = () => {
    if (preview && sessionId) void sshClient.stopPortForward(sessionId, preview.localPort).catch(() => {})
    setPreview(null)
  }

  const kill = (proc: RunningAppProcess) => {
    if (!sessionId) return
    Alert.alert(`Stop process ${proc.pid}?`, `${proc.command}\n\nSends SIGTERM, then SIGKILL if it does not exit.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await sshClient.killProcess(sessionId, proc.pid)
              notify(`Stopped ${proc.pid}`)
              await pollApps()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not stop process', 'negative', 3600)
            }
          })()
        },
      },
    ])
  }

  const streamUrl = streamLocalPort ? `http://127.0.0.1:${streamLocalPort}` : null
  const wide = size === 'expanded'
  const chartH = size === 'compact' ? 180 : 260

  const stats = (
    <Grid columns={wide ? 2 : columns >= 3 ? 4 : 2}>
      <Stat label="CPU" value={tel ? `${tel.cpuPercent}` : '—'} unit="%" caption={tel ? `${tel.cpuCores} cores · load ${tel.loadAvg.split(' ')[0]}` : undefined} emphasis />
      <Stat label="Memory" value={tel ? `${tel.ramUsedGb}` : '—'} unit={tel ? `of ${tel.ramTotalGb} GB` : undefined} caption={tel ? `${tel.ramPercent}% used` : undefined} />
      <Stat label="Disk" value={tel ? `${tel.diskUsedPercent}` : '—'} unit="%" caption={tel?.diskSummary} />
      <Stat label="Network" value={tel ? `${(down + up).toFixed(1)}` : '—'} unit="Mbps" caption={tel ? `↓ ${down.toFixed(1)}  ↑ ${up.toFixed(1)}` : undefined} />
    </Grid>
  )

  const chart = (
    <Card style={{ gap: space.lg, flex: wide ? 2 : undefined }}>
      <View style={styles.chartHead}>
        <View style={{ gap: 2, flex: 1 }}>
          <T variant="label" weight="medium">
            Load
          </T>
          <T variant="meta" mono tone="muted">
            2.5 min window
          </T>
        </View>
        <Legend color={p.accent} label="CPU" value={tel ? `${tel.cpuPercent}%` : '—'} />
        <Legend color={p.chartNeutral} label="RAM" value={tel ? `${tel.ramPercent}%` : '—'} />
      </View>
      <TraceChart height={chartH} capacity={HISTORY} series={[{ values: ram, role: 'quiet' }, { values: cpu, role: 'lead' }]} />
    </Card>
  )

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScreenScroll refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={p.accent} colors={[p.accent]} progressBackgroundColor={p.card} />}>
        <ScreenHeaderInline
          title="Monitor"
          meta={tel ? `up ${tel.uptime} · load ${tel.loadAvg}` : session ? `Reading ${session.host}…` : undefined}
          action={<IconButton icon={RefreshCw} label="Refresh now" onPress={() => void refresh()} />}
        />

        {wide ? (
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'stretch' }}>
            {chart}
            <View style={{ flex: 1 }}>{stats}</View>
          </View>
        ) : (
          <View style={{ gap: space.md }}>
            {chart}
            {stats}
          </View>
        )}

        <Grid columns={size === 'compact' ? 1 : 2} gap={space.md}>
          <Card style={{ gap: space.lg, flex: 1 }}>
            <View style={styles.cardHead}>
              <Gauge size={18} color={p.textSecondary} strokeWidth={1.75} />
              <T variant="label" weight="medium" style={{ flex: 1 }}>
                Server bandwidth
              </T>
              {speed ? (
                <T variant="meta" mono tone="muted">
                  {formatRelativeTime(speed.testedAt)}
                </T>
              ) : null}
            </View>
            {speed ? (
              <View style={{ flexDirection: 'row', gap: space.xxl }}>
                <View style={{ gap: 2 }}>
                  <T variant="meta" tone="muted">
                    Download
                  </T>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
                    <T variant="figure" weight="medium" tabular>
                      {speed.downloadMbps}
                    </T>
                    <T variant="caption" tone="muted">
                      Mbps
                    </T>
                  </View>
                </View>
                <View style={{ gap: 2 }}>
                  <T variant="meta" tone="muted">
                    Connect
                  </T>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
                    <T variant="figure" weight="medium" tabular>
                      {speed.pingMs}
                    </T>
                    <T variant="caption" tone="muted">
                      ms
                    </T>
                  </View>
                </View>
              </View>
            ) : null}
            <T variant="caption" tone="muted">
              Downloads 5 MB from the server to a public endpoint. Measures the server’s link, not your phone’s.
            </T>
            <Button label={testing ? 'Measuring' : speed ? 'Run again' : 'Run test'} variant="secondary" loading={testing} onPress={() => void runSpeed()} />
          </Card>

          <Card style={{ gap: space.lg, flex: 1 }}>
            <View style={styles.cardHead}>
              <MonitorPlay size={18} color={p.textSecondary} strokeWidth={1.75} />
              <T variant="label" weight="medium" style={{ flex: 1 }}>
                Remote screen
              </T>
              <Led state={streamLocalPort ? 'on' : 'off'} size={6} />
              <T variant="meta" mono tone="muted">
                :{streamPort}
              </T>
            </View>
            {streamUrl ? (
              <View style={[styles.streamBox, { borderColor: p.hairline, backgroundColor: p.terminalBg }]}>
                <WebView source={{ uri: streamUrl }} style={{ flex: 1, backgroundColor: p.terminalBg }} scrollEnabled={touch} pointerEvents={touch ? 'auto' : 'none'} />
              </View>
            ) : (
              <T variant="caption" tone="muted">
                Tunnels a noVNC or web desktop on the server through SSH. Change the port in Settings.
              </T>
            )}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button label={streamLocalPort ? 'Close tunnel' : 'Open tunnel'} icon={streamLocalPort ? MonitorStop : MonitorPlay} variant={streamLocalPort ? 'secondary' : 'primary'} onPress={() => void toggleStream()} flex />
              {streamLocalPort ? <IconButton icon={Maximize2} label="Full screen" bordered onPress={() => setStreamFull(true)} /> : null}
            </View>
          </Card>
        </Grid>

        <Section title="Processes" meta={appsLoaded ? `${apps.length} shown · sorted by open ports, then CPU` : undefined}>
          <Card padding={0}>
            {!appsLoaded ? (
              <T variant="caption" tone="muted" style={{ padding: space.lg }}>
                Reading process list…
              </T>
            ) : apps.length === 0 ? (
              <EmptyState icon={Square} title="Nothing notable running" body="Processes using CPU, memory or a port show up here" />
            ) : (
              apps.map((a, i) => (
                <View key={a.pid}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.proc}>
                    <View style={{ flex: 1, gap: space.xs, minWidth: 0 }}>
                      <T variant="label" mono numberOfLines={1}>
                        {a.command}
                      </T>
                      <View style={styles.procMeta}>
                        <T variant="meta" mono tone="muted">
                          pid {a.pid}
                        </T>
                        <T variant="meta" mono tone={a.cpuPercent >= 50 ? 'accent' : 'muted'}>
                          {a.cpuPercent}% cpu
                        </T>
                        <T variant="meta" mono tone="muted">
                          {formatBytes(a.ramMb * 1024 * 1024)}
                        </T>
                        {a.ports.length ? (
                          <T variant="meta" mono tone="secondary">
                            :{a.ports.slice(0, 3).join(' :')}
                          </T>
                        ) : null}
                      </View>
                      <View style={{ maxWidth: 160 }}>
                        <ProgressBar value={a.cpuPercent} tone={a.cpuPercent >= 50 ? 'accent' : 'neutral'} height={2} />
                      </View>
                    </View>
                    {a.ports.length ? <IconButton icon={ExternalLink} label={`Preview port ${a.ports[0]}`} size={36} bordered onPress={() => void openPreview(a)} /> : null}
                    <IconButton icon={Unplug} label={`Stop process ${a.pid}`} size={36} tone="danger" onPress={() => kill(a)} />
                  </View>
                </View>
              ))
            )}
          </Card>
        </Section>

        {instaboxToken ? <InstaboxPanel activeHost={session?.host} /> : null}
      </ScreenScroll>

      <Sheet visible={streamFull && Boolean(streamUrl)} onClose={() => setStreamFull(false)} title="Remote screen" subtitle={`port ${streamPort} over SSH`} tall scroll={false} contentStyle={{ paddingHorizontal: 0, paddingTop: 0 }}>
        {streamUrl ? <WebView source={{ uri: streamUrl }} style={{ flex: 1 }} scrollEnabled={touch} pointerEvents={touch ? 'auto' : 'none'} /> : null}
        <View style={{ paddingHorizontal: space.xl }}>
          <ToggleRow title="Touch passes to remote" value={touch} onChange={setTouch} />
        </View>
      </Sheet>

      <Sheet visible={Boolean(preview)} onClose={closePreview} title={preview ? `Port ${preview.remotePort}` : undefined} subtitle={preview?.title} tall scroll={false} contentStyle={{ paddingHorizontal: 0, paddingTop: 0 }}>
        {preview ? <WebView source={{ uri: `http://127.0.0.1:${preview.localPort}` }} style={{ flex: 1 }} /> : null}
      </Sheet>
    </View>
  )
}

function ScreenHeaderInline({ title, meta, action }: { title: string; meta?: string; action?: React.ReactNode }) {
  const { size } = useLayout()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: size === 'compact' ? space.lg : space.xxl, minHeight: 40 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="title" weight="medium">
          {title}
        </T>
        {meta ? (
          <T variant="meta" mono tone="muted" numberOfLines={1}>
            {meta}
          </T>
        ) : null}
      </View>
      {action}
    </View>
  )
}

const styles = StyleSheet.create({
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: space.lg, flexWrap: 'wrap' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  streamBox: { height: 200, borderRadius: radius.control, borderWidth: 1, overflow: 'hidden' },
  proc: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingHorizontal: space.lg },
  procMeta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 2 },
})
