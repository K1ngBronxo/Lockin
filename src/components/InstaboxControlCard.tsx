import React, { useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import * as Haptics from 'expo-haptics'
import {
  KeyRound,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Server,
  Zap,
} from 'lucide-react-native'
import type { InstaboxMachine } from '../services/instaboxApi'
import { useLockinStore } from '../store/useLockinStore'
import { LiquidGlassButton } from './LiquidGlassButton'

interface InstaboxControlCardProps {
  /** When shown on ConnectScreen, tapping a machine can wake + connect directly */
  allowWakeConnect?: boolean
  /** When shown on LiveComputeScreen, optionally filter to active connected host first */
  activeHost?: string
}

export function InstaboxControlCard({ allowWakeConnect = false, activeHost }: InstaboxControlCardProps) {
  const palette = useLockinStore((s) => s.palette)
  const instaboxToken = useLockinStore((s) => s.instaboxToken)
  const instaboxMachines = useLockinStore((s) => s.instaboxMachines)
  const instaboxLoading = useLockinStore((s) => s.instaboxLoading)
  const instaboxBusyId = useLockinStore((s) => s.instaboxBusyId)
  const instaboxError = useLockinStore((s) => s.instaboxError)
  const saveInstaboxToken = useLockinStore((s) => s.saveInstaboxToken)
  const refreshInstaboxMachines = useLockinStore((s) => s.refreshInstaboxMachines)
  const controlInstaboxMachine = useLockinStore((s) => s.controlInstaboxMachine)
  const wakeAndConnectMachine = useLockinStore((s) => s.wakeAndConnectMachine)

  const [tokenInput, setTokenInput] = useState('')
  const [expandedSetup, setExpandedSetup] = useState(false)

  const handleLinkToken = async () => {
    if (!tokenInput.trim()) return
    const ok = await saveInstaboxToken(tokenInput)
    if (ok) {
      setTokenInput('')
      setExpandedSetup(false)
    }
  }

  const handleAction = (machine: InstaboxMachine, action: 'resume' | 'start' | 'suspend' | 'stop' | 'restart') => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    if (action === 'stop' || action === 'restart') {
      Alert.alert(
        `${action === 'restart' ? 'Restart' : 'Stop'} ${machine.name}?`,
        action === 'restart'
          ? 'This stops and starts the VPS cleanly. Active SSH connections will briefly drop.'
          : 'This shuts down the VPS cleanly while keeping your files.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: action === 'restart' ? 'Restart' : 'Stop',
            style: 'destructive',
            onPress: () => void controlInstaboxMachine(machine, action),
          },
        ],
      )
      return
    }
    void controlInstaboxMachine(machine, action)
  }

  // Sort active host first when connected
  const sortedMachines = [...instaboxMachines].sort((a, b) => {
    if (!activeHost) return 0
    const aMatch = a.hostname === activeHost || activeHost.includes(a.name) ? 1 : 0
    const bMatch = b.hostname === activeHost || activeHost.includes(b.name) ? 1 : 0
    return bMatch - aMatch
  })

  if (!instaboxToken) {
    return (
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <Pressable
          onPress={() => setExpandedSetup((v) => !v)}
          style={styles.setupHeader}
        >
          <View style={[styles.iconBadge, { backgroundColor: palette.surfaceSubtle }]}>
            <Zap size={15} color={palette.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.ink }]}>
              InstaBox Cloud Control
            </Text>
            <Text style={[styles.sub, { color: palette.inkMuted }]}>
              Wake idle VPS, pause, stop &amp; restart from Lock in
            </Text>
          </View>
          <Text style={[styles.linkAction, { color: palette.ink }]}>
            {expandedSetup ? 'Hide' : 'Link'}
          </Text>
        </Pressable>

        {expandedSetup && (
          <View style={{ marginTop: 14 }}>
            <Text style={[styles.helper, { color: palette.inkSecondary }]}>
              Paste an InstaBox API key (`ibk_...`) or OAuth token (`iboa_...`). Stored only on your phone.
            </Text>

            <View
              style={[
                styles.tokenInputWrap,
                { backgroundColor: palette.surfaceSubtle, borderColor: palette.borderStrong },
              ]}
            >
              <KeyRound size={15} color={palette.inkMuted} />
              <TextInput
                value={tokenInput}
                onChangeText={setTokenInput}
                placeholder="ibk_... or iboa_..."
                placeholderTextColor={palette.inkMuted}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={[styles.tokenInput, { color: palette.ink }]}
              />
            </View>

            {instaboxError ? (
              <Text style={[styles.errText, { color: palette.danger }]}>{instaboxError}</Text>
            ) : null}

            <View style={styles.setupButtons}>
              <Pressable
                onPress={() => void Linking.openURL('https://dashboard.instabox.sh/api-keys')}
                style={[styles.outlineBtn, { borderColor: palette.borderStrong }]}
              >
                <Text style={[styles.outlineBtnText, { color: palette.ink }]}>Get Key</Text>
              </Pressable>

              <LiquidGlassButton
                label={instaboxLoading ? 'Verifying...' : 'Link InstaBox'}
                variant="dark"
                height={42}
                borderRadius={11}
                disabled={instaboxLoading || !tokenInput.trim()}
                onPress={() => void handleLinkToken()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
      </View>
    )
  }

  return (
    <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.ink }]}>InstaBox Servers</Text>
          <Text style={[styles.sub, { color: palette.inkMuted }]}>
            Resume idle VPS, pause, stop, or restart directly
          </Text>
        </View>
        <Pressable
          onPress={() => void refreshInstaboxMachines()}
          hitSlop={10}
          style={[styles.refreshBtn, { backgroundColor: palette.surfaceSubtle }]}
        >
          {instaboxLoading ? (
            <ActivityIndicator size="small" color={palette.ink} />
          ) : (
            <RefreshCw size={14} color={palette.ink} />
          )}
        </Pressable>
      </View>

      {instaboxError ? (
        <Text style={[styles.errText, { color: palette.danger }]}>{instaboxError}</Text>
      ) : null}

      {sortedMachines.length === 0 ? (
        <Text style={[styles.emptyText, { color: palette.inkMuted }]}>
          No InstaBox machines found on this account.
        </Text>
      ) : (
        <View style={{ gap: 10, marginTop: 12 }}>
          {sortedMachines.map((m) => {
            const busy = instaboxBusyId === m.id
            const isRunning = m.state === 'running'
            const isPaused = m.state === 'paused' || m.state === 'suspended'
            const isStopped = m.state === 'stopped'

            return (
              <View
                key={m.id}
                style={[
                  styles.machineBox,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                ]}
              >
                <View style={styles.machineTop}>
                  <Server size={15} color={palette.ink} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameLine}>
                      <Text numberOfLines={1} style={[styles.machineName, { color: palette.ink }]}>
                        {m.name}
                      </Text>
                      <View
                        style={[
                          styles.stateBadge,
                          {
                            backgroundColor: isRunning ? palette.ink : palette.card,
                            borderColor: palette.borderStrong,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stateText,
                            { color: isRunning ? palette.bg : palette.inkSecondary },
                          ]}
                        >
                          {busy ? 'Working...' : isPaused ? 'Idle / Paused' : m.state}
                        </Text>
                      </View>
                    </View>
                    <Text numberOfLines={1} style={[styles.machineMeta, { color: palette.inkMuted }]}>
                      {m.hostname || m.id}
                      {m.vcpus ? ` • ${m.vcpus} vCPU` : ''}
                      {m.memMiB ? ` • ${(m.memMiB / 1024).toFixed(0)} GB` : ''}
                    </Text>
                  </View>
                </View>

                {/* Lifecycle Action Row */}
                <View style={styles.actionRow}>
                  {!isRunning ? (
                    <Pressable
                      disabled={busy}
                      onPress={() =>
                        allowWakeConnect
                          ? void wakeAndConnectMachine(m)
                          : handleAction(m, isStopped ? 'start' : 'resume')
                      }
                      style={[
                        styles.ctrlBtnPrimary,
                        { backgroundColor: palette.ink, opacity: busy ? 0.5 : 1 },
                      ]}
                    >
                      <Play size={12} color={palette.bg} />
                      <Text style={[styles.ctrlBtnPrimaryText, { color: palette.bg }]}>
                        {allowWakeConnect
                          ? isStopped
                            ? 'Start & Connect'
                            : 'Resume & Connect'
                          : isStopped
                            ? 'Start'
                            : 'Resume'}
                      </Text>
                    </Pressable>
                  ) : (
                    <>
                      {allowWakeConnect && (
                        <Pressable
                          disabled={busy}
                          onPress={() => void wakeAndConnectMachine(m)}
                          style={[
                            styles.ctrlBtnPrimary,
                            { backgroundColor: palette.ink, opacity: busy ? 0.5 : 1 },
                          ]}
                        >
                          <Zap size={12} color={palette.bg} />
                          <Text style={[styles.ctrlBtnPrimaryText, { color: palette.bg }]}>
                            Connect
                          </Text>
                        </Pressable>
                      )}
                      <Pressable
                        disabled={busy}
                        onPress={() => handleAction(m, 'suspend')}
                        style={[
                          styles.ctrlBtn,
                          { backgroundColor: palette.card, borderColor: palette.borderStrong },
                        ]}
                      >
                        <Pause size={12} color={palette.ink} />
                        <Text style={[styles.ctrlBtnText, { color: palette.ink }]}>Pause</Text>
                      </Pressable>
                    </>
                  )}

                  <Pressable
                    disabled={busy}
                    onPress={() => handleAction(m, 'restart')}
                    style={[
                      styles.ctrlBtn,
                      { backgroundColor: palette.card, borderColor: palette.borderStrong },
                    ]}
                  >
                    <RotateCw size={12} color={palette.ink} />
                    <Text style={[styles.ctrlBtnText, { color: palette.ink }]}>Restart</Text>
                  </Pressable>

                  {isRunning && (
                    <Pressable
                      disabled={busy}
                      onPress={() => handleAction(m, 'stop')}
                      style={[
                        styles.ctrlBtn,
                        { backgroundColor: palette.card, borderColor: palette.borderStrong },
                      ]}
                    >
                      <Power size={12} color={palette.danger} />
                      <Text style={[styles.ctrlBtnText, { color: palette.danger }]}>Stop</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )
          })}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  setupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 12,
    marginTop: 2,
  },
  linkAction: {
    fontSize: 13,
    fontWeight: '600',
  },
  helper: {
    fontSize: 12,
    lineHeight: 17,
  },
  tokenInputWrap: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
  },
  tokenInput: {
    flex: 1,
    fontSize: 13.5,
  },
  errText: {
    fontSize: 12,
    marginTop: 8,
  },
  setupButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  outlineBtn: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    marginTop: 12,
  },
  machineBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  machineTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  machineName: {
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  stateBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stateText: {
    fontSize: 10.5,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  machineMeta: {
    fontSize: 11.5,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  ctrlBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  ctrlBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
  },
  ctrlBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
})
