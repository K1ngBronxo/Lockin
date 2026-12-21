import React, { useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { Moon, Power, Smartphone, Sun, Trash2 } from 'lucide-react-native'
import { LiquidGlassButton } from '../components/LiquidGlassButton'
import { useLockinStore } from '../store/useLockinStore'

export function SettingsScreen() {
  const palette = useLockinStore((s) => s.palette)
  const theme = useLockinStore((s) => s.theme)
  const setTheme = useLockinStore((s) => s.setTheme)
  const notchMode = useLockinStore((s) => s.notchMode)
  const setNotchMode = useLockinStore((s) => s.setNotchMode)
  const session = useLockinStore((s) => s.session)
  const disconnect = useLockinStore((s) => s.disconnect)
  const streamPort = useLockinStore((s) => s.streamPort)
  const setStreamPort = useLockinStore((s) => s.setStreamPort)
  const terminalFontSize = useLockinStore((s) => s.terminalFontSize)
  const setTerminalFontSize = useLockinStore((s) => s.setTerminalFontSize)
  const clearRecentHosts = useLockinStore((s) => s.clearRecentHosts)
  const instaboxToken = useLockinStore((s) => s.instaboxToken)
  const instaboxUserEmail = useLockinStore((s) => s.instaboxUserEmail)
  const clearInstaboxToken = useLockinStore((s) => s.clearInstaboxToken)

  const [portDraft, setPortDraft] = useState(String(streamPort))

  const handleDisconnect = () => {
    Alert.alert('Disconnect SSH session?', `End connection to ${session?.host}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Disconnect',
        style: 'destructive',
        onPress: () => void disconnect(),
      },
    ])
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bg }}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.pageTitle, { color: palette.ink }]}>Settings</Text>
      <Text style={[styles.pageSubtitle, { color: palette.inkMuted }]}>
        Lock in • Monochrome SSH Preferences
      </Text>

      {/* Theme Toggle */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Appearance</Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={styles.segmentRow}>
          {([
            { id: 'light', label: 'Light Monochrome', icon: Sun },
            { id: 'dark', label: 'Dark Graphite', icon: Moon },
          ] as const).map((item) => {
            const Icon = item.icon
            const active = theme === item.id
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  void Haptics.selectionAsync()
                  void setTheme(item.id)
                }}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? palette.ink : 'transparent',
                    borderColor: active ? palette.ink : palette.border,
                  },
                ]}
              >
                <Icon size={15} color={active ? palette.bg : palette.inkSecondary} />
                <Text
                  style={[
                    styles.segmentLabel,
                    { color: active ? palette.bg : palette.inkSecondary },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>

      {/* Dynamic Island Notch Calibration (Samsung A07) */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Dynamic Island Notch</Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={styles.rowHeader}>
          <Smartphone size={15} color={palette.inkSecondary} />
          <Text style={[styles.rowDesc, { color: palette.inkSecondary }]}>
            Adapted for Samsung A07 small center waterdrop selfie camera
          </Text>
        </View>
        <View style={styles.segmentRow}>
          {([
            { id: 'a07-notch', label: 'Samsung A07 Notch' },
            { id: 'below-notch', label: 'Below Status Bar' },
          ] as const).map((opt) => {
            const active = notchMode === opt.id
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  void Haptics.selectionAsync()
                  setNotchMode(opt.id)
                }}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? palette.ink : 'transparent',
                    borderColor: active ? palette.ink : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    { color: active ? palette.bg : palette.inkSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>

      {/* Terminal & Live Stream Config */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Terminal &amp; Stream</Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={[styles.settingRow, { borderBottomColor: palette.border }]}>
          <Text style={[styles.settingLabel, { color: palette.ink }]}>Terminal Font Size</Text>
          <View style={styles.fontSizeRow}>
            {[11, 12, 13, 14].map((sz) => {
              const active = terminalFontSize === sz
              return (
                <Pressable
                  key={sz}
                  onPress={() => setTerminalFontSize(sz)}
                  style={[
                    styles.sizePill,
                    {
                      backgroundColor: active ? palette.ink : palette.surfaceSubtle,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: active ? palette.bg : palette.ink }}>
                    {sz}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View style={styles.settingRow}>
          <Text style={[styles.settingLabel, { color: palette.ink }]}>Live Stream Port (noVNC/X11)</Text>
          <TextInput
            value={portDraft}
            onChangeText={setPortDraft}
            keyboardType="number-pad"
            onEndEditing={() => {
              const parsed = Number(portDraft)
              if (parsed > 0 && parsed <= 65535) setStreamPort(parsed)
              else setPortDraft(String(streamPort))
            }}
            style={[
              styles.portInput,
              { color: palette.ink, backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          />
        </View>
      </View>

      {/* Session & History */}
      <Text style={[styles.sectionTitle, { color: palette.ink }]}>Session</Text>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={[styles.settingRow, { borderBottomColor: palette.border }]}>
          <Text style={[styles.settingLabel, { color: palette.inkMuted }]}>Host</Text>
          <Text style={[styles.settingValue, { color: palette.ink }]}>
            {session ? `${session.username}@${session.host}:${session.port}` : 'Disconnected'}
          </Text>
        </View>
        {instaboxToken ? (
          <View style={[styles.settingRow, { borderBottomColor: palette.border }]}>
            <Text style={[styles.settingLabel, { color: palette.inkMuted }]}>
              InstaBox Cloud ({instaboxUserEmail || 'Linked'})
            </Text>
            <Pressable
              onPress={() => {
                void clearInstaboxToken()
                Alert.alert('Unlinked', 'InstaBox API key / OAuth token removed from this device.')
              }}
            >
              <Text style={[styles.settingValue, { color: palette.danger }]}>Unlink</Text>
            </Pressable>
          </View>
        ) : null}
        <Pressable
          onPress={() => {
            void clearRecentHosts()
            Alert.alert('History cleared', 'Saved recent SSH hosts have been removed.')
          }}
          style={styles.settingRow}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Trash2 size={15} color={palette.inkSecondary} />
            <Text style={[styles.settingLabel, { color: palette.ink }]}>Clear Recent Hosts</Text>
          </View>
        </Pressable>
      </View>

      {session && (
        <LiquidGlassButton
          label="Disconnect Session"
          variant="dark"
          height={48}
          borderRadius={14}
          onPress={handleDisconnect}
          iconLeft={<Power size={16} color={palette.mode === 'dark' ? '#141416' : '#FFFFFF'} />}
          style={{ marginTop: 20 }}
        />
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 32,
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
    fontSize: 14,
    fontWeight: '700',
    marginTop: 20,
    marginBottom: 8,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  rowDesc: {
    fontSize: 12,
    flex: 1,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
  },
  segmentLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  settingValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  fontSizeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  sizePill: {
    width: 30,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portInput: {
    width: 72,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
  },
})
