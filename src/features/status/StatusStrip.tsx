import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { ChevronDown } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { layout, space } from '../../theme/tokens'
import { useLockinStore } from '../../store/useLockinStore'
import { latencyState } from '../../services/format'
import { Led, T } from '../../ui'
import { haptic } from '../../hooks/useHaptics'

/**
 * Replaces the old Dynamic Island. A quiet strip under the system status bar:
 * link LED + host + latency on the left, the current activity on the right.
 * Tap opens the Activity sheet with session details, transfers and the log.
 */
export function StatusStrip() {
  const p = useTheme()
  const session = useLockinStore((s) => s.session)
  const notice = useLockinStore((s) => s.notice)
  const transfers = useLockinStore((s) => s.transfers)
  const streamLocalPort = useLockinStore((s) => s.streamLocalPort)
  const setActivityOpen = useLockinStore((s) => s.setActivityOpen)

  const active = transfers.filter((t) => t.status === 'uploading' || t.status === 'queued')
  const uploading = active.find((t) => t.status === 'uploading')
  const totalBytes = active.reduce((a, t) => a + t.totalBytes, 0)
  const sentBytes = active.reduce((a, t) => a + t.bytesSent, 0)
  const pct = totalBytes > 0 ? Math.round((sentBytes / totalBytes) * 100) : 0

  let right: React.ReactNode = null
  if (notice) {
    right = (
      <View style={styles.right}>
        {notice.tone === 'progress' ? <ActivityIndicator size="small" color={p.accent} style={{ transform: [{ scale: 0.7 }] }} /> : null}
        <T
          variant="caption"
          numberOfLines={1}
          tone={notice.tone === 'negative' ? 'negative' : notice.tone === 'positive' ? 'positive' : 'secondary'}
          style={{ flexShrink: 1 }}
        >
          {notice.text}
        </T>
      </View>
    )
  } else if (active.length > 0) {
    right = (
      <View style={styles.right}>
        <T variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
          {active.length > 1 ? `Uploading ${active.length} files` : `Uploading ${uploading?.fileName ?? active[0].fileName}`}
        </T>
        <T variant="meta" mono tone="accent">
          {pct}%
        </T>
      </View>
    )
  } else if (streamLocalPort) {
    right = (
      <View style={styles.right}>
        <Led state="busy" size={6} />
        <T variant="caption" tone="secondary">
          Screen tunnel open
        </T>
      </View>
    )
  }

  const led = session ? latencyState(session.latencyMs) : notice?.tone === 'progress' ? 'busy' : 'off'

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        session ? `Connected to ${session.host}, ${session.latencyMs} milliseconds. Open activity` : 'Open activity'
      }
      onPress={() => {
        haptic('select')
        setActivityOpen(true)
      }}
      style={({ pressed }) => [
        styles.strip,
        { borderBottomColor: p.hairline, backgroundColor: pressed ? p.raised : p.bg },
      ]}
    >
      <View style={styles.left}>
        <Led state={led} />
        <T variant="caption" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
          {session ? `${session.username}@${session.host}` : 'Not connected'}
        </T>
        {session ? (
          <T variant="meta" mono tone="muted">
            {session.latencyMs > 0 ? `${session.latencyMs} ms` : '— ms'}
          </T>
        ) : null}
      </View>
      {right ?? <View style={{ flex: 1 }} />}
      <ChevronDown size={16} color={p.textMuted} strokeWidth={1.75} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  strip: {
    height: layout.statusStripHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1, minWidth: 0, maxWidth: '60%' },
  right: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm, minWidth: 0 },
})
