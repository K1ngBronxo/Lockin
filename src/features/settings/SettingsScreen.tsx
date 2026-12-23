import React, { useEffect, useState } from 'react'
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Constants from 'expo-constants'
import { AArrowDown, AArrowUp, Check, LogOut, Monitor, Moon, Sun } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'
import { ACCENTS, TERMINAL_THEMES, font, radius, space, type AccentKey, type TerminalThemeKey } from '../../theme/tokens'
import { haptic } from '../../hooks/useHaptics'
import { authenticate } from '../shell/AppLock'
import { DEFAULT_PREFS, useLockinStore } from '../../store/useLockinStore'
import type { ThemePreference } from '../../theme/tokens'
import { GLASS_SUPPORTED, Button, Card, Divider, Grid, IconButton, Input, ScreenScroll, Section, Segmented, T, ToggleRow } from '../../ui'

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

function AccentPicker() {
  const p = useTheme()
  const accent = useLockinStore((s) => s.prefs.accent)
  const setPrefs = useLockinStore((s) => s.setPrefs)
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.dataRow}>
        <T variant="body" style={{ flex: 1 }}>
          Accent
        </T>
        <T variant="caption" tone="accent">
          {ACCENTS[accent].label}
        </T>
      </View>
      <View style={styles.swatches}>
        {(Object.keys(ACCENTS) as AccentKey[]).map((key) => {
          const on = key === accent
          const fill = ACCENTS[key][p.mode]
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={`${ACCENTS[key].label} accent`}
              accessibilityState={{ checked: on }}
              onPress={() => {
                haptic('light')
                setPrefs({ accent: key })
              }}
              style={[styles.swatchRing, { borderColor: on ? fill : 'transparent' }]}
            >
              <View style={[styles.swatch, { backgroundColor: fill }]}>{on ? <Check size={18} color={ACCENTS[key].on} strokeWidth={2.5} /> : null}</View>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function TerminalThemePicker() {
  const p = useTheme()
  const current = useLockinStore((s) => s.prefs.terminalTheme)
  const setPrefs = useLockinStore((s) => s.setPrefs)
  return (
    <View style={{ gap: space.md }}>
      <T variant="body">Colors</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.xl }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.xl }}>
        {(Object.keys(TERMINAL_THEMES) as TerminalThemeKey[]).map((key) => {
          const t = TERMINAL_THEMES[key]
          const on = key === current
          const line = { fontFamily: font.mono, fontSize: 10, lineHeight: 15 }
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={`${t.label} terminal colors`}
              accessibilityState={{ checked: on }}
              onPress={() => {
                haptic('light')
                setPrefs({ terminalTheme: key })
              }}
              style={{ gap: space.sm, alignItems: 'center' }}
            >
              <View style={[styles.themeCard, { backgroundColor: t.bg, borderColor: on ? p.accent : p.hairlineStrong }]}>
                <T style={[line, { color: t.ansi[2] }]}>root@box</T>
                <T style={[line, { color: t.text }]}>$ ls</T>
                <T style={[line, { color: t.ansi[4] }]}>
                  apps <T style={[line, { color: t.ansi[3] }]}>run.sh</T>
                </T>
              </View>
              <T variant="meta" weight={on ? 'medium' : 'regular'} tone={on ? 'accent' : 'secondary'}>
                {t.label}
              </T>
            </Pressable>
          )
        })}
      </ScrollView>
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
        <AccentPicker />
        <Divider />
        {GLASS_SUPPORTED ? (
          <>
            <View style={{ gap: space.md }}>
              <View style={{ gap: 2 }}>
                <T variant="body">Liquid Glass</T>
                <T variant="caption" tone="muted">
                  Tab bar, buttons, switches and sheets
                </T>
              </View>
              <Segmented
                value={prefs.glass}
                onChange={(glass) => setPrefs({ glass })}
                options={[
                  { value: 'clear', label: 'Clear' },
                  { value: 'frosted', label: 'Frosted' },
                  { value: 'off', label: 'Off' },
                ]}
              />
            </View>
            <Divider />
          </>
        ) : null}
        <ToggleRow title="Haptic feedback" subtitle="Light taps on presses and selections" value={prefs.haptics} onChange={(v) => setPrefs({ haptics: v })} />
      </Card>
    </Section>
  )

  const toggleLock = async (on: boolean) => {
    // Prove it works before turning it on, and that it is you before turning it off.
    const ok = await authenticate(on ? 'Turn on app lock' : 'Turn off app lock').catch(() => false)
    if (ok) setPrefs({ appLock: on })
    else notify(on ? 'App lock stays off' : 'App lock stays on')
  }

  const behavior = (
    <Section title="Lock and connection">
      <Card padding={space.lg} style={{ gap: space.xs }}>
        <ToggleRow
          title={Platform.OS === 'ios' ? 'Lock with Face ID' : 'App lock'}
          subtitle="Asks each time you come back to the app"
          value={prefs.appLock}
          onChange={(v) => void toggleLock(v)}
        />
        <Divider />
        <ToggleRow title="Reconnect by itself" subtitle="When the link drops or the phone was asleep" value={prefs.autoReconnect} onChange={(v) => setPrefs({ autoReconnect: v })} />
        <Divider />
        <ToggleRow title="Keep the screen on" subtitle="While connected to a server" value={prefs.keepAwake} onChange={(v) => setPrefs({ keepAwake: v })} />
      </Card>
    </Section>
  )

  const terminal = (
    <Section title="Terminal and editor">
      <Card style={{ gap: space.lg }}>
        <TerminalThemePicker />
        <Divider />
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
            <T style={{ fontFamily: font.mono, fontSize: fs, color: p.terminalAnsi[2] }}>root@box</T>:<T style={{ fontFamily: font.mono, fontSize: fs, color: p.terminalAnsi[4] }}>~</T>$ uptime{'\n'}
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
        SSH via {Platform.OS === 'ios' ? 'libssh2' : 'JSch'} · no passwords stored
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
          {behavior}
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
            {behavior}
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
  swatches: { flexDirection: 'row', justifyContent: 'space-between' },
  swatchRing: { padding: 3, borderRadius: 27, borderWidth: 2 },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  themeCard: { width: 96, borderRadius: radius.control, borderWidth: 2, padding: space.sm + 2 },
  kv: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  preview: { borderRadius: radius.control, borderWidth: 1, padding: space.md },
  dataRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
})
