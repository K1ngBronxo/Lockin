import React, { useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Clock, History, Pencil, Pin, PinOff, Server, Trash2 } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'
import { layout, radius, space } from '../../theme/tokens'
import { useLockinStore, type RecentHost } from '../../store/useLockinStore'
import { formatRelativeTime, parseSshHostUrl, sshClient } from '../../services/sshClient'
import { Button, Card, Divider, Input, Led, ListRow, Section, Sheet, T, ToggleRow, IconButton } from '../../ui'
import { haptic } from '../../hooks/useHaptics'
import { Wordmark } from '../shell/Wordmark'
import { InstaboxPanel } from './InstaboxPanel'
import { Glow } from './Glow'

function HostActions({ host, onClose }: { host: RecentHost | null; onClose: () => void }) {
  const removeRecentHost = useLockinStore((s) => s.removeRecentHost)
  const togglePinHost = useLockinStore((s) => s.togglePinHost)
  const renameHost = useLockinStore((s) => s.renameHost)
  const [renaming, setRenaming] = useState(false)
  const [label, setLabel] = useState('')

  const close = () => {
    setRenaming(false)
    onClose()
  }

  return (
    <Sheet
      visible={Boolean(host)}
      onClose={close}
      title={host?.label || host?.host}
      subtitle={host ? `${host.username}@${host.host}:${host.port}` : undefined}
      footer={
        renaming ? (
          <>
            <Button label="Cancel" variant="secondary" onPress={() => setRenaming(false)} flex />
            <Button
              label="Save name"
              variant="primary"
              onPress={() => {
                if (host) void renameHost(host.id, label)
                close()
              }}
              flex
            />
          </>
        ) : undefined
      }
    >
      {host && renaming ? (
        <Input label="Name" value={label} onChangeText={setLabel} placeholder={host.host} autoFocus autoCapitalize="words" />
      ) : host ? (
        <View>
          <ListRow
            icon={host.pinned ? PinOff : Pin}
            title={host.pinned ? 'Unpin' : 'Pin to top'}
            onPress={() => {
              void togglePinHost(host.id)
              close()
            }}
          />
          <ListRow
            icon={Pencil}
            title="Rename"
            onPress={() => {
              setLabel(host.label ?? '')
              setRenaming(true)
            }}
          />
          <ListRow
            icon={Trash2}
            title="Remove from recents"
            tone="danger"
            onPress={() => {
              void removeRecentHost(host.id)
              close()
            }}
          />
        </View>
      ) : null}
    </Sheet>
  )
}

export function ConnectScreen() {
  const p = useTheme()
  const insets = useSafeAreaInsets()
  const { size, gutter } = useLayout()
  const recentHosts = useLockinStore((s) => s.recentHosts)
  const connecting = useLockinStore((s) => s.connecting)
  const connectError = useLockinStore((s) => s.connectError)
  const connectHost = useLockinStore((s) => s.connectHost)
  const notice = useLockinStore((s) => s.notice)
  const setActivityOpen = useLockinStore((s) => s.setActivityOpen)
  const events = useLockinStore((s) => s.events)

  const [hostInput, setHostInput] = useState(recentHosts[0] ? `ssh ${recentHosts[0].username}@${recentHosts[0].host}` : '')
  const [portInput, setPortInput] = useState(recentHosts[0] ? String(recentHosts[0].port) : '22')
  const [saveHistory, setSaveHistory] = useState(true)
  const [actionHost, setActionHost] = useState<RecentHost | null>(null)

  const parsed = useMemo(() => (hostInput.trim() ? parseSshHostUrl(hostInput, Number(portInput) || 22) : null), [hostInput, portInput])
  const portValid = Number(portInput) > 0 && Number(portInput) <= 65535
  const canConnect = Boolean(parsed?.host) && portValid && !connecting

  const connect = () => {
    if (!canConnect) return
    haptic('light')
    void connectHost(hostInput, parsed?.port ?? (Number(portInput) || 22), saveHistory)
  }

  const quick = (h: RecentHost) => {
    haptic('light')
    setHostInput(`ssh ${h.username}@${h.host}`)
    setPortInput(String(h.port))
    void connectHost(`ssh ${h.username}@${h.host}`, h.port, true)
  }

  const wide = size !== 'compact'

  const form = (
    <Card style={{ gap: space.lg }} padding={wide ? space.xxl : space.xl}>
      <View style={{ gap: space.xs }}>
        <T variant="heading" weight="medium">
          New connection
        </T>
        <T variant="caption" tone="secondary">
          Paste an SSH command or a user@host address. Keys on the server are used, no password needed.
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <Input
          label="Host"
          value={hostInput}
          onChangeText={setHostInput}
          placeholder="ssh root@instabox.sh"
          mono
          returnKeyType="go"
          onSubmitEditing={connect}
          containerStyle={{ flex: 1 }}
        />
        <Input
          label="Port"
          value={portInput}
          onChangeText={(v) => setPortInput(v.replace(/[^0-9]/g, '').slice(0, 5))}
          keyboardType="number-pad"
          mono
          containerStyle={{ width: 88 }}
          error={!portValid ? ' ' : null}
        />
      </View>
      {parsed?.host ? (
        <T variant="meta" mono tone="muted" numberOfLines={1}>
          {parsed.username}@{parsed.host} · port {parsed.port}
        </T>
      ) : null}
      <ToggleRow title="Save to recents" value={saveHistory} onChange={setSaveHistory} />
      {connectError ? (
        <View style={[styles.error, { backgroundColor: p.raised, borderColor: p.hairline }]}>
          <Led state="fault" />
          <T variant="caption" tone="negative" style={{ flex: 1 }}>
            {connectError}
          </T>
        </View>
      ) : null}
      <Button label={connecting ? notice?.text ?? 'Connecting' : 'Connect'} variant="accent" onPress={connect} disabled={!canConnect} loading={connecting} />
      {!sshClient.isNativeAvailable() ? (
        <T variant="meta" tone="muted" align="center">
          SSH runs in the installed app only
        </T>
      ) : null}
    </Card>
  )

  const recents = (
    <Section title="Recent" meta={recentHosts.length ? String(recentHosts.length) : undefined}>
      {recentHosts.length === 0 ? (
        <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <History size={18} color={p.textMuted} strokeWidth={1.75} />
          <T variant="caption" tone="muted" style={{ flex: 1 }}>
            Servers you connect to appear here for one-tap reconnect
          </T>
        </Card>
      ) : (
        <Card padding={space.xs}>
          {recentHosts.map((h, i) => (
            <View key={h.id}>
              {i > 0 ? <Divider inset={48} /> : null}
              <ListRow
                leading={
                  <View style={[styles.hostIcon, { backgroundColor: p.raised }]}>
                    <Server size={16} color={p.textSecondary} strokeWidth={1.75} />
                  </View>
                }
                title={h.label || h.host}
                subtitle={`${h.username}@${h.host}${h.port !== 22 ? `:${h.port}` : ''} · ${formatRelativeTime(h.lastConnectedAt)}`}
                monoSubtitle
                onPress={() => quick(h)}
                onLongPress={() => setActionHost(h)}
                trailing={
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {h.pinned ? <Pin size={14} color={p.textMuted} strokeWidth={1.75} /> : null}
                    <IconButton icon={Pencil} label={`Options for ${h.host}`} size={36} tone="muted" onPress={() => setActionHost(h)} />
                  </View>
                }
              />
            </View>
          ))}
        </Card>
      )}
    </Section>
  )

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: p.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Glow />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: insets.top + (wide ? space.x5 : space.xxl),
          paddingBottom: insets.bottom + space.x4,
          paddingLeft: insets.left + gutter,
          paddingRight: insets.right + gutter,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: wide ? 1040 : layout.maxContent, alignSelf: 'center', gap: space.x3 }}>
          <View style={styles.top}>
            <Wordmark />
            {events.length > 0 ? (
              <Button label="Log" size="sm" variant="ghost" icon={Clock} onPress={() => setActivityOpen(true)} />
            ) : null}
          </View>

          <View style={{ gap: space.sm, maxWidth: 560 }}>
            <T variant="display" weight="medium" style={size === 'compact' ? { fontSize: 28, lineHeight: 34 } : undefined}>
              Your servers, from your pocket
            </T>
            <T variant="body" tone="secondary">
              Browse files, run a shell and watch load on any box you can reach over SSH.
            </T>
          </View>

          {wide ? (
            <View style={{ flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' }}>
              <View style={{ flex: 1.1, gap: space.x3 }}>{form}</View>
              <View style={{ flex: 1, gap: space.x3 }}>
                {recents}
                <InstaboxPanel connectable />
              </View>
            </View>
          ) : (
            <>
              {form}
              {recents}
              <InstaboxPanel connectable />
            </>
          )}
        </View>
      </ScrollView>
      <HostActions host={actionHost} onClose={() => setActionHost(null)} />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 },
  error: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.control, borderWidth: 1 },
  hostIcon: { width: 32, height: 32, borderRadius: radius.tag + 2, alignItems: 'center', justifyContent: 'center' },
})
