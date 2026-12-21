import React, { useEffect, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import Constants from 'expo-constants'
import { AArrowDown, AArrowUp, LogOut, Monitor, Moon, Sun } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'
import { font, radius, space } from '../../theme/tokens'
import { DEFAULT_PREFS, useLockinStore } from '../../store/useLockinStore'
import type { ThemePreference } from '../../theme/tokens'
import { Button, Card, Divider, Grid, IconButton, Input, ScreenScroll, Section, Segmented, T, ToggleRow } from '../../ui'

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.kv}>
      <T variant="caption" tone="secondary" style={{ width: 96 }}>
        {label}
      </T>
      <T variant="caption" mono numberOfLines={1} style={{ flex: 1 }} selectable>
        {value}
      </T>
    </View>
  )
}

export function SettingsScreen(_: { active: boolean }) {
  const p = useTheme()
  const { size } = useLayout()
  const prefs = useLockinStore((s) => s.prefs)
  const setPrefs = useLockinStore((s) => s.setPrefs)
  const session = useLockinStore((s) => s.session)
  const disconnect = useLockinStore((s) => s.disconnect)
  const recentCount = useLockinStore((s) => s.recentHosts.length)
  const clearRecentHosts = useLockinStore((s) => s.clearRecentHosts)
  const instaboxToken = useLockinStore((s) => s.instaboxToken)
  const instaboxUserEmail = useLockinStore((s) => s.instaboxUserEmail)
  const clearInstaboxToken = useLockinStore((s) => s.clearInstaboxToken)
  const notify = useLockinStore((s) => s.notify)

  const [portDraft, setPortDraft] = useState(String(prefs.streamPort))
  useEffect(() => setPortDraft(String(prefs.streamPort)), [prefs.streamPort])
  const portValid = Number(portDraft) > 0 && Number(portDraft) <= 65535

  const version = Constants.expoConfig?.version ?? '2.0.0'
  const fs = prefs.terminalFontSize

  const appearance = (
    <Section title="Appearance">
      <Card style={{ gap: space.lg }}>
        <Segmented<ThemePreference>
          value={prefs.theme}
          onChange={(v) => setPrefs({ theme: v })}
          options={[
            { value: 'system', label: 'System', icon: Monitor },
            { value: 'light', label: 'Light', icon: Sun },
            { value: 'dark', label: 'Dark', icon: Moon },
          ]}
        />
        <Divider />
        <ToggleRow title="Haptic feedback" subtitle="Light taps on presses and selections" value={prefs.haptics} onChange={(v) => setPrefs({ haptics: v })} />
      </Card>
    </Section>
  )

  const terminal = (
    <Section title="Terminal and editor">
      <Card style={{ gap: space.lg }}>
        <View style={styles.stepper}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="body">Text size</T>
            <T variant="caption" tone="muted">
              Used by the terminal and the file editor
            </T>
          </View>
          <IconButton icon={AArrowDown} label="Smaller" bordered disabled={fs <= 10} onPress={() => setPrefs({ terminalFontSize: fs - 1 })} />
          <T variant="label" mono style={{ width: 40 }} align="center">
            {fs}
          </T>
          <IconButton icon={AArrowUp} label="Larger" bordered disabled={fs >= 20} onPress={() => setPrefs({ terminalFontSize: fs + 1 })} />
        </View>
        <View style={[styles.preview, { backgroundColor: p.terminalBg, borderColor: p.hairline }]}>
          <T style={{ fontFamily: font.mono, fontSize: fs, lineHeight: Math.round(fs * 1.45), color: p.terminalText }}>
            root@box:~$ uptime{'\n'}
            <T style={{ fontFamily: font.mono, fontSize: fs, color: p.terminalMuted }}> 14:02 up 12 days, load 0.24 0.19 0.12</T>
          </T>
        </View>
        <Divider />
        <ToggleRow title="Show hidden files" subtitle="Dotfiles in the Files tab" value={prefs.showHidden} onChange={(v) => setPrefs({ showHidden: v })} />
      </Card>
    </Section>
  )

  const remote = (
    <Section title="Remote screen">
      <Card style={{ gap: space.md }}>
        <Input
          label="Port on the server"
          value={portDraft}
          onChangeText={(v) => setPortDraft(v.replace(/[^0-9]/g, '').slice(0, 5))}
          keyboardType="number-pad"
          mono
          hint="noVNC usually listens on 6080"
          error={portValid ? null : 'Use a port from 1 to 65535'}
          onEndEditing={() => {
            if (portValid && Number(portDraft) !== prefs.streamPort) {
              setPrefs({ streamPort: Number(portDraft) })
              notify(`Remote screen port set to ${portDraft}`)
            }
          }}
        />
      </Card>
    </Section>
  )

  const sessionCard = session ? (
    <Section title="Session">
      <Card style={{ gap: space.md }}>
        <Row label="Host" value={session.host} />
        <Row label="User" value={session.username} />
        <Row label="Port" value={String(session.port)} />
        <Row label="Home" value={session.homeDir} />
        <Button label="Disconnect" icon={LogOut} variant="danger" onPress={() => void disconnect()} style={{ marginTop: space.sm }} />
      </Card>
    </Section>
  ) : null

  const data = (
    <Section title="Saved on this phone">
      <Card padding={space.lg} style={{ gap: space.md }}>
        <View style={styles.dataRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="body">Recent servers</T>
            <T variant="caption" tone="muted">
              {recentCount} saved
            </T>
          </View>
          <Button
            label="Clear"
            size="sm"
            variant="secondary"
            disabled={!recentCount}
            onPress={() =>
              Alert.alert('Clear recent servers?', 'Pinned servers are removed too.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Clear', style: 'destructive', onPress: () => void clearRecentHosts() },
              ])
            }
          />
        </View>
        <Divider />
        <View style={styles.dataRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="body">InstaBox key</T>
            <T variant="caption" tone="muted" numberOfLines={1}>
              {instaboxToken ? instaboxUserEmail ?? 'Linked' : 'Not linked'}
            </T>
          </View>
          <Button label="Unlink" size="sm" variant="secondary" disabled={!instaboxToken} onPress={() => void clearInstaboxToken()} />
        </View>
        <Divider />
        <View style={styles.dataRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="body">Terminal snippets</T>
            <T variant="caption" tone="muted">
              {prefs.snippets.length} saved
            </T>
          </View>
          <Button
            label="Reset"
            size="sm"
            variant="secondary"
            onPress={() =>
              Alert.alert('Reset snippets?', 'Your snippets are replaced with the defaults.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Reset', style: 'destructive', onPress: () => setPrefs({ snippets: DEFAULT_PREFS.snippets }) },
              ])
            }
          />
        </View>
      </Card>
    </Section>
  )

  const about = (
    <View style={{ gap: space.xs, alignItems: 'center', paddingVertical: space.lg }}>
      <T variant="caption" tone="muted">
        Lock in {version}
      </T>
      <T variant="meta" tone="muted" mono>
        SSH via JSch · keys stay on the server
      </T>
    </View>
  )

  return (
    <ScreenScroll>
      <View style={{ paddingTop: size === 'compact' ? space.lg : space.xxl, gap: 2 }}>
        <T variant="title" weight="medium">
          Settings
        </T>
      </View>
      {size === 'compact' ? (
        <>
          {appearance}
          {terminal}
          {remote}
          {sessionCard}
          {data}
        </>
      ) : (
        <Grid columns={2} gap={space.xxl}>
          <View style={{ gap: space.x3 }}>
            {appearance}
            {terminal}
          </View>
          <View style={{ gap: space.x3 }}>
            {sessionCard}
            {remote}
            {data}
          </View>
        </Grid>
      )}
      {about}
    </ScreenScroll>
  )
}

const styles = StyleSheet.create({
  kv: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  preview: { borderRadius: radius.control, borderWidth: 1, padding: space.md },
  dataRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
})
