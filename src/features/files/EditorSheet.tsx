import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { Save, WrapText } from 'lucide-react-native'
import type { NativeFileEntry } from '../../../modules/lockin-ssh'
import { useTheme } from '../../theme/useTheme'
import { font, radius, space } from '../../theme/tokens'
import { useLockinStore } from '../../store/useLockinStore'
import { sshClient } from '../../services/sshClient'
import { Button, IconButton, Keycap, Sheet, T } from '../../ui'
import { haptic } from '../../hooks/useHaptics'

const TOKENS = ['  ', '{', '}', '(', ')', '[', ']', '<', '>', '=', ':', ';', '"', "'", '/', '#', '$', '|', '&', '-', '_']

export function EditorSheet({ entry, onClose, onSaved }: { entry: NativeFileEntry | null; onClose: () => void; onSaved: () => void }) {
  const p = useTheme()
  const session = useLockinStore((s) => s.session)
  const notify = useLockinStore((s) => s.notify)
  const fontSize = useLockinStore((s) => s.prefs.terminalFontSize)
  const [content, setContent] = useState('')
  const [original, setOriginal] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [wrap, setWrap] = useState(true)
  const selection = useRef({ start: 0, end: 0 })

  useEffect(() => {
    if (!entry || !session) return
    let alive = true
    setLoading(true)
    setContent('')
    setOriginal('')
    sshClient
      .readFile(session.sessionId, entry.path)
      .then((text) => {
        if (!alive) return
        setContent(text)
        setOriginal(text)
      })
      .catch((err) => {
        if (!alive) return
        Alert.alert('Could not open file', err instanceof Error ? err.message : 'Try again')
        onClose()
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.path, session?.sessionId])

  const dirty = content !== original
  const lines = useMemo(() => (content ? content.split('\n').length : 0), [content])

  const save = async () => {
    if (!session || !entry || saving) return
    setSaving(true)
    try {
      await sshClient.writeFile(session.sessionId, entry.path, content)
      setOriginal(content)
      haptic('success')
      notify(`Saved ${entry.name}`, 'positive')
      onSaved()
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try again')
    } finally {
      setSaving(false)
    }
  }

  const close = () => {
    if (!dirty) return onClose()
    Alert.alert('Discard changes?', `${entry?.name} has unsaved edits.`, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose },
    ])
  }

  const insert = (token: string) => {
    haptic('select')
    const { start, end } = selection.current
    setContent((prev) => prev.slice(0, start) + token + prev.slice(end))
    const next = start + token.length
    selection.current = { start: next, end: next }
  }

  return (
    <Sheet
      visible={Boolean(entry)}
      onClose={close}
      title={entry?.name}
      subtitle={entry ? `${entry.path}${dirty ? ' · edited' : ''}` : undefined}
      tall
      scroll={false}
      contentStyle={{ paddingHorizontal: space.md, gap: space.sm }}
      footer={
        <>
          <IconButton icon={WrapText} label={wrap ? 'Turn off line wrap' : 'Turn on line wrap'} active={wrap} onPress={() => setWrap((v) => !v)} />
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <T variant="meta" mono tone="muted">
              {lines} lines · {content.length.toLocaleString()} chars
            </T>
          </View>
          <Button label="Save" icon={Save} variant={dirty ? 'accent' : 'secondary'} disabled={!dirty} loading={saving} onPress={() => void save()} />
        </>
      }
    >
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={p.accent} />
        </View>
      ) : (
        <>
          <View style={[styles.editor, { backgroundColor: p.terminalBg, borderColor: p.hairline }]}>
            <ScrollView horizontal={!wrap} contentContainerStyle={!wrap ? { minWidth: '100%' } : { flex: 1 }} style={{ flex: 1 }}>
              <TextInput
                value={content}
                onChangeText={setContent}
                onSelectionChange={(e) => {
                  selection.current = e.nativeEvent.selection
                }}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                textAlignVertical="top"
                scrollEnabled
                selectionColor={p.accent}
                style={[
                  styles.input,
                  { color: p.terminalText, fontFamily: font.mono, fontSize, lineHeight: Math.round(fontSize * 1.5) },
                  !wrap && { minWidth: 1200 },
                ]}
              />
            </ScrollView>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs }} style={{ flexGrow: 0 }}>
            {TOKENS.map((t) => (
              <Keycap key={t} label={t === '  ' ? 'tab' : t} accessibilityLabel={t === '  ' ? 'Insert indent' : `Insert ${t}`} onPress={() => insert(t)} />
            ))}
          </ScrollView>
        </>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  editor: { flex: 1, borderRadius: radius.control, borderWidth: 1, overflow: 'hidden' },
  input: { flex: 1, padding: space.md },
})
