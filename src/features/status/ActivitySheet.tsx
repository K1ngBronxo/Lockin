import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Ban, CircleCheck, CircleX, Clock, LogOut, Upload, X } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { radius, space } from '../../theme/tokens'
import { useLockinStore, type TransferItem } from '../../store/useLockinStore'
import { formatBytes, formatClock, formatDuration, formatRate, latencyState } from '../../services/format'
import { Button, Divider, IconButton, Led, ProgressBar, Section, Sheet, T, Grid } from '../../ui'

function TransferRow({ t }: { t: TransferItem }) {
  const p = useTheme()
  const cancelTransfer = useLockinStore((s) => s.cancelTransfer)
  const live = t.status === 'uploading' || t.status === 'queued'
  const Icon = t.status === 'complete' ? CircleCheck : t.status === 'error' ? CircleX : t.status === 'cancelled' ? Ban : Upload
  const color = t.status === 'complete' ? p.positive : t.status === 'error' ? p.negative : p.textSecondary
  const meta =
    t.status === 'uploading'
      ? `${formatBytes(t.bytesSent)} of ${formatBytes(t.totalBytes)} · ${formatRate(t.speedBytesPerSec)}`
      : t.status === 'queued'
        ? `Queued · ${formatBytes(t.totalBytes)}`
        : t.status === 'complete'
          ? `${formatBytes(t.totalBytes)} · ${t.destDir}`
          : t.status === 'error'
            ? t.error ?? 'Failed'
            : 'Cancelled'
  return (
    <View style={styles.transfer}>
      <Icon size={18} color={color} strokeWidth={1.75} />
      <View style={{ flex: 1, gap: space.xs }}>
        <T variant="label" numberOfLines={1}>
          {t.fileName}
        </T>
        {t.status === 'uploading' ? <ProgressBar value={t.percent} /> : null}
        <T variant="meta" mono tone={t.status === 'error' ? 'negative' : 'muted'} numberOfLines={1}>
          {meta}
        </T>
      </View>
      {live ? <IconButton icon={X} label={`Cancel ${t.fileName}`} size={36} onPress={() => void cancelTransfer(t.id)} /> : null}
    </View>
  )
}

export function ActivitySheet() {
  const p = useTheme()
  const open = useLockinStore((s) => s.activityOpen)
  const setOpen = useLockinStore((s) => s.setActivityOpen)
  const session = useLockinStore((s) => s.session)
  const transfers = useLockinStore((s) => s.transfers)
  const events = useLockinStore((s) => s.events)
  const clearFinished = useLockinStore((s) => s.clearFinishedTransfers)
  const cancelAll = useLockinStore((s) => s.cancelAllTransfers)
  const clearEvents = useLockinStore((s) => s.clearEvents)
  const disconnect = useLockinStore((s) => s.disconnect)
  const refreshLatency = useLockinStore((s) => s.refreshLatency)

  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!open) return
    void refreshLatency()
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [open, refreshLatency])

  const live = transfers.filter((t) => t.status === 'uploading' || t.status === 'queued')
  const finished = transfers.length - live.length

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Activity" subtitle={session ? 'Session, transfers and log' : 'Recent log'}>
      {session ? (
        <View style={[styles.sessionCard, { backgroundColor: p.sunken, borderColor: p.hairline }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Led state={latencyState(session.latencyMs)} />
            <T variant="label" weight="medium" numberOfLines={1} style={{ flex: 1 }}>
              {session.username}@{session.host}
            </T>
          </View>
          <Grid columns={3} gap={space.sm}>
            <View style={{ gap: 2 }}>
              <T variant="meta" tone="muted">Latency</T>
              <T variant="label" mono>{session.latencyMs > 0 ? `${session.latencyMs} ms` : '—'}</T>
            </View>
            <View style={{ gap: 2 }}>
              <T variant="meta" tone="muted">Port</T>
              <T variant="label" mono>{session.port}</T>
            </View>
            <View style={{ gap: 2 }}>
              <T variant="meta" tone="muted">Connected</T>
              <T variant="label" mono>{formatDuration(now - session.connectedAt)}</T>
            </View>
          </Grid>
          <T variant="meta" tone="muted" mono numberOfLines={1}>
            home {session.homeDir}
          </T>
        </View>
      ) : null}

      {transfers.length > 0 ? (
        <Section
          title="Transfers"
          meta={live.length ? `${live.length} active` : `${finished} done`}
          action={
            live.length > 0 ? (
              <Button label="Cancel all" size="sm" variant="ghost" onPress={() => void cancelAll()} />
            ) : (
              <Button label="Clear" size="sm" variant="ghost" onPress={clearFinished} />
            )
          }
        >
          <View>
            {transfers.slice(0, 12).map((t, i) => (
              <View key={t.id}>
                {i > 0 ? <Divider inset={30} /> : null}
                <TransferRow t={t} />
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      <Section
        title="Log"
        meta={events.length ? String(events.length) : undefined}
        action={events.length ? <Button label="Clear" size="sm" variant="ghost" onPress={clearEvents} /> : undefined}
      >
        {events.length === 0 ? (
          <View style={styles.logEmpty}>
            <Clock size={16} color={p.textMuted} strokeWidth={1.75} />
            <T variant="caption" tone="muted">
              Connections, uploads and errors show up here
            </T>
          </View>
        ) : (
          <View style={{ gap: space.sm }}>
            {events.slice(0, 30).map((e) => (
              <View key={e.id} style={styles.logRow}>
                <T variant="meta" mono tone="muted" style={{ width: 64 }}>
                  {formatClock(e.at)}
                </T>
                <T
                  variant="caption"
                  tone={e.tone === 'negative' ? 'negative' : e.tone === 'positive' ? 'primary' : 'secondary'}
                  style={{ flex: 1 }}
                >
                  {e.text}
                </T>
              </View>
            ))}
          </View>
        )}
      </Section>

      {session ? (
        <Button
          label="Disconnect"
          icon={LogOut}
          variant="danger"
          onPress={() => {
            setOpen(false)
            void disconnect()
          }}
        />
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  sessionCard: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: space.md },
  transfer: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  logRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  logEmpty: { flexDirection: 'row', gap: space.sm, alignItems: 'center', paddingVertical: space.sm },
})
