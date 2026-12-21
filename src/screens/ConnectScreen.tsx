import React, { useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import * as Haptics from 'expo-haptics'
import { ArrowRight, Check, Lock, Terminal, Trash2 } from 'lucide-react-native'
import { InstaboxControlCard } from '../components/InstaboxControlCard'
import { LiquidGlassButton } from '../components/LiquidGlassButton'
import { formatRelativeTime } from '../services/sshClient'
import { useLockinStore } from '../store/useLockinStore'

export function ConnectScreen() {
  const palette = useLockinStore((s) => s.palette)
  const recentHosts = useLockinStore((s) => s.recentHosts)
  const connecting = useLockinStore((s) => s.connecting)
  const connectError = useLockinStore((s) => s.connectError)
  const connectHost = useLockinStore((s) => s.connectHost)
  const removeRecentHost = useLockinStore((s) => s.removeRecentHost)

  const [hostInput, setHostInput] = useState('ssh root@instabox.sh')
  const [portInput, setPortInput] = useState('22')
  const [editingPort, setEditingPort] = useState(false)
  const [saveHistory, setSaveHistory] = useState(true)

  const handleConnect = async () => {
    const port = Number(portInput) || 22
    await connectHost(hostInput, port, saveHistory)
  }

  const handleQuickReconnect = async (username: string, host: string, port: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    setHostInput(`ssh ${username}@${host}`)
    setPortInput(String(port))
    await connectHost(`ssh ${username}@${host}`, port, true)
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: palette.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Minimal Brand Header (matches 05-connect.jpg) */}
        <View style={styles.brandBlock}>
          <View style={styles.titleRow}>
            <Text style={[styles.brandTitle, { color: palette.ink }]}>lock in</Text>
            <View
              style={[
                styles.lockBadge,
                { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
              ]}
            >
              <Lock size={17} color={palette.ink} strokeWidth={2.2} />
            </View>
          </View>
          <Text style={[styles.brandSubtitle, { color: palette.inkSecondary }]}>
            SSH File Manager • instabox.sh
          </Text>
        </View>

        {/* Quick SSH Connect Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: palette.border,
            },
          ]}
        >
          <Text style={[styles.cardTitle, { color: palette.ink }]}>Quick SSH Connect</Text>
          <Text style={[styles.cardSubtitle, { color: palette.inkSecondary }]}>
            Instant passwordless connection via host URL
          </Text>

          {/* Single Glass-Bordered SSH Host URL Input */}
          <View
            style={[
              styles.inputBox,
              {
                backgroundColor: palette.surfaceSubtle,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.inputLabel, { color: palette.inkMuted }]}>SSH Host URL</Text>
              <TextInput
                value={hostInput}
                onChangeText={setHostInput}
                placeholder="ssh root@instabox.sh"
                placeholderTextColor={palette.inkMuted}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={() => void handleConnect()}
                style={[styles.inputField, { color: palette.ink }]}
              />
            </View>
            <Terminal size={18} color={palette.inkMuted} />
          </View>

          {/* Port 22 Badge (tap to adjust if custom port) */}
          <View style={styles.portRow}>
            {editingPort ? (
              <View
                style={[
                  styles.portBadge,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.borderStrong },
                ]}
              >
                <Text style={[styles.portText, { color: palette.inkSecondary }]}>Port </Text>
                <TextInput
                  value={portInput}
                  onChangeText={setPortInput}
                  keyboardType="number-pad"
                  autoFocus
                  onBlur={() => setEditingPort(false)}
                  onSubmitEditing={() => setEditingPort(false)}
                  style={[styles.portInput, { color: palette.ink }]}
                />
              </View>
            ) : (
              <Pressable
                onPress={() => setEditingPort(true)}
                style={[
                  styles.portBadge,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.portText, { color: palette.inkSecondary }]}>
                  Port {portInput || '22'}
                </Text>
              </Pressable>
            )}
          </View>

          <Text style={[styles.helperText, { color: palette.inkMuted }]}>
            No password or private key required for this instabox session
          </Text>

          <LiquidGlassButton
            label={connecting ? 'Connecting...' : 'Lock in & Connect'}
            variant="dark"
            disabled={connecting || !hostInput.trim()}
            onPress={() => void handleConnect()}
            iconRight={
              !connecting ? (
                <ArrowRight
                  size={16}
                  color={palette.mode === 'dark' ? '#141416' : '#FFFFFF'}
                  strokeWidth={2.2}
                />
              ) : undefined
            }
            height={52}
            borderRadius={14}
            style={{ marginTop: 14 }}
          />

          {connectError ? (
            <Text style={[styles.statusLine, { color: palette.danger }]}>{connectError}</Text>
          ) : (
            <Text style={[styles.statusLine, { color: palette.inkMuted }]}>
              {connecting ? 'Establishing passwordless SSH session...' : 'Ready to connect'}
            </Text>
          )}
        </View>

        {/* InstaBox Cloud Control: Wake idle VPS, pause, stop, restart without opening browser */}
        <View style={{ marginTop: 16 }}>
          <InstaboxControlCard allowWakeConnect />
        </View>

        {/* Recent Connections */}
        <View style={styles.recentSection}>
          <Text style={[styles.recentHeading, { color: palette.ink }]}>Recent Connections</Text>

          {recentHosts.length === 0 ? (
            <Text style={[styles.emptyRecent, { color: palette.inkMuted }]}>
              Recent instabox.sh hosts will appear here for 1-tap reconnect.
            </Text>
          ) : (
            <View style={{ marginTop: 4 }}>
              {recentHosts.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => void handleQuickReconnect(item.username, item.host, item.port)}
                  style={[styles.recentRow, { borderBottomColor: palette.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.recentHost, { color: palette.ink }]}>
                      {item.username}@{item.host}
                      <Text style={{ color: palette.inkMuted, fontWeight: '400' }}>
                        {' '}
                        • Connected {formatRelativeTime(item.lastConnectedAt)}
                      </Text>
                    </Text>
                  </View>
                  <Pressable
                    hitSlop={10}
                    onPress={() => void removeRecentHost(item.id)}
                    style={{ padding: 4 }}
                  >
                    <Trash2 size={14} color={palette.inkMuted} />
                  </Pressable>
                </Pressable>
              ))}
            </View>
          )}

          {/* Save host to history toggle */}
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync()
              setSaveHistory((v) => !v)
            }}
            style={styles.checkboxRow}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: saveHistory ? palette.ink : palette.borderStrong,
                  backgroundColor: saveHistory ? palette.ink : 'transparent',
                },
              ]}
            >
              {saveHistory && <Check size={11} color={palette.bg} strokeWidth={3} />}
            </View>
            <Text style={[styles.checkboxLabel, { color: palette.inkMuted }]}>
              Save host to history
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 36,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: 22,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -1,
  },
  lockBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandSubtitle: {
    fontSize: 13.5,
    marginTop: 5,
    letterSpacing: -0.1,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.05,
    shadowRadius: 18,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  cardSubtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  inputBox: {
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  inputField: {
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 2,
    marginTop: 1,
  },
  portRow: {
    flexDirection: 'row',
    marginTop: 12,
  },
  portBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  portText: {
    fontSize: 12,
    fontWeight: '500',
  },
  portInput: {
    fontSize: 12,
    fontWeight: '600',
    minWidth: 36,
    padding: 0,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 12,
  },
  statusLine: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 12,
  },
  recentSection: {
    marginTop: 26,
    paddingHorizontal: 2,
  },
  recentHeading: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 6,
  },
  emptyRecent: {
    fontSize: 12.5,
    marginTop: 4,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recentHost: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 16,
  },
  checkbox: {
    width: 17,
    height: 17,
    borderRadius: 5,
    borderWidth: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxLabel: {
    fontSize: 12.5,
  },
})
