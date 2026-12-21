import React, { useState } from 'react'
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from 'react-native'
import { KeyRound, Pause, Play, Power, RefreshCw, RotateCcw, Server } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { radius, space } from '../../theme/tokens'
import { useLockinStore, type MachineAction } from '../../store/useLockinStore'
import type { InstaboxMachine } from '../../services/instaboxApi'
import { Button, Card, Divider, IconButton, Input, Led, Section, T } from '../../ui'

function machineLed(m: InstaboxMachine, busy: boolean) {
  if (busy) return 'busy' as const
  if (m.state === 'running') return 'on' as const
  if (m.state === 'paused' || m.state === 'suspended' || m.state === 'starting' || m.state === 'stopping') return 'busy' as const
  return 'off' as const
}

function stateLabel(m: InstaboxMachine, busy: boolean) {
  if (busy) return 'Working'
  if (m.state === 'paused' || m.state === 'suspended') return 'Paused'
  return m.state.charAt(0).toUpperCase() + m.state.slice(1)
}

export function MachineRow({ m, connectable, activeHost }: { m: InstaboxMachine; connectable: boolean; activeHost?: string }) {
  const busyId = useLockinStore((s) => s.instaboxBusyId)
  const control = useLockinStore((s) => s.controlInstaboxMachine)
  const wakeAndConnect = useLockinStore((s) => s.wakeAndConnectMachine)
  const connecting = useLockinStore((s) => s.connecting)
  const busy = busyId === m.id
  const running = m.state === 'running'
  const paused = m.state === 'paused' || m.state === 'suspended'
  const isActive = Boolean(activeHost && (m.hostname === activeHost || activeHost.includes(m.name)))

  const act = (action: MachineAction) => {
    if (action === 'stop' || action === 'restart') {
      Alert.alert(
        `${action === 'restart' ? 'Restart' : 'Stop'} ${m.name}?`,
        action === 'restart'
          ? 'The server stops and starts again. Open SSH sessions drop for a moment.'
          : 'The server shuts down. Files on disk are kept.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: action === 'restart' ? 'Restart' : 'Stop', style: 'destructive', onPress: () => void control(m, action) },
        ],
      )
      return
    }
    void control(m, action)
  }

  const specs = [m.vcpus ? `${m.vcpus} vCPU` : null, m.memMiB ? `${Math.round(m.memMiB / 1024)} GB` : null, m.region].filter(Boolean).join(' · ')

  return (
    <View style={styles.machine}>
      <View style={styles.machineHead}>
        <Led state={machineLed(m, busy)} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="label" weight="medium" numberOfLines={1}>
            {m.name}
            {isActive ? '  ·  this session' : ''}
          </T>
          <T variant="meta" mono tone="muted" numberOfLines={1}>
            {stateLabel(m, busy)}
            {specs ? ` · ${specs}` : ''}
          </T>
        </View>
        {busy ? <ActivityIndicator size="small" /> : null}
      </View>
      <View style={styles.machineActions}>
        {connectable ? (
          <Button
            label={running ? 'Connect' : 'Wake and connect'}
            size="sm"
            variant="primary"
            disabled={busy || connecting}
            onPress={() => void wakeAndConnect(m)}
            flex
          />
        ) : !running ? (
          <Button label={paused ? 'Resume' : 'Start'} icon={Play} size="sm" variant="secondary" disabled={busy} onPress={() => act(paused ? 'resume' : 'start')} flex />
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {running ? <IconButton icon={Pause} label={`Pause ${m.name}`} size={36} bordered disabled={busy} onPress={() => act('suspend')} /> : null}
        <IconButton icon={RotateCcw} label={`Restart ${m.name}`} size={36} bordered disabled={busy} onPress={() => act('restart')} />
        {m.state !== 'stopped' ? (
          <IconButton icon={Power} label={`Stop ${m.name}`} size={36} bordered tone="danger" disabled={busy} onPress={() => act('stop')} />
        ) : null}
      </View>
    </View>
  )
}

export function InstaboxPanel({ connectable = false, activeHost }: { connectable?: boolean; activeHost?: string }) {
  const p = useTheme()
  const token = useLockinStore((s) => s.instaboxToken)
  const machines = useLockinStore((s) => s.instaboxMachines)
  const loading = useLockinStore((s) => s.instaboxLoading)
  const error = useLockinStore((s) => s.instaboxError)
  const email = useLockinStore((s) => s.instaboxUserEmail)
  const save = useLockinStore((s) => s.saveInstaboxToken)
  const refresh = useLockinStore((s) => s.refreshInstaboxMachines)
  const [draft, setDraft] = useState('')

  if (!token) {
    return (
      <Section title="InstaBox servers">
        <Card style={{ gap: space.lg }}>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <View style={[styles.iconTile, { backgroundColor: p.raised, borderColor: p.hairline }]}>
              <Server size={18} color={p.textSecondary} strokeWidth={1.75} />
            </View>
            <T variant="caption" tone="secondary" style={{ flex: 1 }}>
              Link an API key to see your machines, wake paused ones before connecting, and pause, stop or restart them from here.
            </T>
          </View>
          <Input
            icon={KeyRound}
            value={draft}
            onChangeText={setDraft}
            placeholder="ibk_… or iboa_…"
            secureTextEntry
            mono
            error={error}
            onSubmitEditing={() => void save(draft).then((ok) => ok && setDraft(''))}
          />
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button label="Get a key" variant="ghost" onPress={() => void Linking.openURL('https://dashboard.instabox.sh/api-keys')} />
            <Button
              label="Link"
              variant="secondary"
              loading={loading}
              disabled={!draft.trim()}
              onPress={() => void save(draft).then((ok) => ok && setDraft(''))}
              flex
            />
          </View>
        </Card>
      </Section>
    )
  }

  return (
    <Section
      title="InstaBox servers"
      meta={email ?? undefined}
      action={<IconButton icon={RefreshCw} label="Refresh machines" size={36} onPress={() => void refresh()} disabled={loading} />}
    >
      <Card padding={0}>
        {error ? (
          <T variant="caption" tone="negative" style={{ padding: space.lg }}>
            {error}
          </T>
        ) : null}
        {machines.length === 0 && !loading ? (
          <T variant="caption" tone="muted" style={{ padding: space.lg }}>
            No machines on this account yet
          </T>
        ) : null}
        {machines.length === 0 && loading ? <ActivityIndicator style={{ padding: space.lg }} /> : null}
        {machines.map((m, i) => (
          <View key={m.id}>
            {i > 0 ? <Divider /> : null}
            <MachineRow m={m} connectable={connectable} activeHost={activeHost} />
          </View>
        ))}
      </Card>
    </Section>
  )
}

const styles = StyleSheet.create({
  machine: { padding: space.lg, gap: space.md },
  machineHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  machineActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconTile: { width: 36, height: 36, borderRadius: radius.control, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
})
