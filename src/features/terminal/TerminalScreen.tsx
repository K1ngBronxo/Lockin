import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AArrowDown, AArrowUp, BookMarked, Copy, Eraser, Plus, SendHorizontal, Trash2, X } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { useLayout } from '../../hooks/useLayout'
import { font, radius, space } from '../../theme/tokens'
import { useLockinStore } from '../../store/useLockinStore'
import { sshClient } from '../../services/sshClient'
import { haptic } from '../../hooks/useHaptics'
import { useBottomSpace } from '../../hooks/useBottomSpace'
import { useKeyboardInset } from '../../hooks/useKeyboardInset'
import { applyOutput, plainText } from './ansi'
import { TerminalText } from './TerminalText'
import { Button, Divider, IconButton, Input, Keycap, ListRow, Section, Sheet, T } from '../../ui'

interface TermTab {
  id: string
  index: number
  buffer: string
  status: 'opening' | 'open' | 'closed'
}

const KEYS: Array<{ label: string; seq?: string; mod?: 'ctrl' | 'alt'; a11y?: string }> = [
  { label: 'esc', seq: '\u001b', a11y: 'Escape' },
  { label: 'tab', seq: '\t', a11y: 'Tab' },
  { label: 'ctrl', mod: 'ctrl', a11y: 'Control modifier' },
  { label: 'alt', mod: 'alt', a11y: 'Alt modifier' },
  { label: '↑', seq: '\u001b[A', a11y: 'Up arrow' },
  { label: '↓', seq: '\u001b[B', a11y: 'Down arrow' },
  { label: '←', seq: '\u001b[D', a11y: 'Left arrow' },
  { label: '→', seq: '\u001b[C', a11y: 'Right arrow' },
  { label: '^C', seq: '\u0003', a11y: 'Interrupt, control C' },
  { label: '^D', seq: '\u0004', a11y: 'End of input, control D' },
  { label: '^Z', seq: '\u001a', a11y: 'Suspend, control Z' },
  { label: '^L', seq: '\u000c', a11y: 'Clear screen, control L' },
  { label: '|', seq: undefined },
  { label: '/', seq: undefined },
  { label: '~', seq: undefined },
  { label: '-', seq: undefined },
]

export function TerminalScreen({ active }: { active: boolean }) {
  const p = useTheme()
  const { size, gutter } = useLayout()
  const insets = useSafeAreaInsets()
  /** Space already left under this screen by the shell (side navigation only) */
  const below = size === 'compact' ? 0 : insets.bottom
  const session = useLockinStore((s) => s.session)
  const sessionId = session?.sessionId
  const prefs = useLockinStore((s) => s.prefs)
  const setPrefs = useLockinStore((s) => s.setPrefs)
  const request = useLockinStore((s) => s.terminalRequest)
  const consumeRequest = useLockinStore((s) => s.consumeTerminalRequest)
  const addSnippet = useLockinStore((s) => s.addSnippet)
  const removeSnippet = useLockinStore((s) => s.removeSnippet)
  const notify = useLockinStore((s) => s.notify)

  const [tabs, setTabs] = useState<TermTab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [ctrl, setCtrl] = useState(false)
  const [alt, setAlt] = useState(false)
  const [snippetsOpen, setSnippetsOpen] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newCommand, setNewCommand] = useState('')

  const counter = useRef(0)
  const scrollRef = useRef<ScrollView>(null)
  const inputRef = useRef<TextInput>(null)
  const tabsRef = useRef<TermTab[]>([])
  tabsRef.current = tabs

  const fontSize = prefs.terminalFontSize
  const bottomSpace = useBottomSpace()
  const keyboard = useKeyboardInset()

  // Tell the server how many characters fit, so output wraps at the screen edge.
  const [pane, setPane] = useState({ width: 0, height: 0 })
  const cols = pane.width ? Math.max(20, Math.floor((pane.width - space.md * 2 - 2) / (fontSize * 0.6))) : 80
  const rows = pane.height ? Math.max(6, Math.floor((pane.height - space.md * 2) / Math.round(fontSize * 1.45))) : 30
  const grid = useRef({ cols, rows })
  grid.current = { cols, rows }
  const openIds = tabs.filter((t) => t.status === 'open').map((t) => t.id).join(',')
  useEffect(() => {
    if (!openIds) return
    const timer = setTimeout(() => {
      openIds.split(',').forEach((id) => void sshClient.resizeShell(id, cols, rows).catch(() => {}))
    }, 200)
    return () => clearTimeout(timer)
  }, [cols, rows, openIds])
  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0] ?? null

  const openTab = useCallback(async (): Promise<string | null> => {
    if (!sessionId) return null
    counter.current += 1
    const id = `term-${Date.now()}-${counter.current}`
    const tab: TermTab = { id, index: counter.current, buffer: '', status: 'opening' }
    setTabs((prev) => [...prev, tab])
    setActiveId(id)
    try {
      await sshClient.openShell(sessionId, id, grid.current.cols, grid.current.rows)
      setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, status: 'open' } : t)))
      return id
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open shell'
      setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, status: 'closed', buffer: `${t.buffer}${msg}\n` } : t)))
      return null
    }
  }, [sessionId])

  const closeTab = async (id: string) => {
    await sshClient.closeShell(id).catch(() => {})
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id)
      setActiveId((cur) => (cur === id ? next[next.length - 1]?.id ?? null : cur))
      return next
    })
  }

  // New session: drop old tabs and open one shell. Keyed on the session id so
  // latency refreshes never reopen shells.
  useEffect(() => {
    const old = tabsRef.current
    old.forEach((t) => void sshClient.closeShell(t.id).catch(() => {}))
    setTabs([])
    setActiveId(null)
    counter.current = 0
    if (sessionId) void openTab()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  useEffect(() => {
    const sub = sshClient.onShellOutput(({ tabId, data }) => {
      setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, buffer: applyOutput(t.buffer, data) } : t)))
    })
    return () => sub.remove()
  }, [])

  const write = useCallback(async (tabId: string | undefined, data: string) => {
    if (!tabId) return
    try {
      await sshClient.writeShell(tabId, data)
    } catch {
      setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, status: 'closed' } : t)))
    }
  }, [])

  // Commands sent from other screens (Files: "Open in terminal")
  useEffect(() => {
    if (!request || !sessionId) return
    const cmd = request.command
    consumeRequest()
    void (async () => {
      let target = tabsRef.current.find((t) => t.id === activeId && t.status === 'open')?.id ?? tabsRef.current.find((t) => t.status === 'open')?.id
      if (!target) target = (await openTab()) ?? undefined
      await write(target, `${cmd}\n`)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id])

  const submit = async () => {
    if (!activeTab) return
    let payload = input
    if (ctrl && payload.length === 1) {
      const code = payload.toUpperCase().charCodeAt(0) - 64
      if (code >= 1 && code <= 26) {
        await write(activeTab.id, String.fromCharCode(code))
        setInput('')
        setCtrl(false)
        return
      }
    }
    if (alt && payload.length > 0) {
      payload = `\u001b${payload}`
      setAlt(false)
    }
    await write(activeTab.id, `${payload}\n`)
    setInput('')
  }

  const pressKey = async (k: (typeof KEYS)[number]) => {
    haptic('select')
    if (k.mod === 'ctrl') return setCtrl((v) => !v)
    if (k.mod === 'alt') return setAlt((v) => !v)
    if (!k.seq) {
      setInput((v) => v + k.label)
      inputRef.current?.focus()
      return
    }
    await write(activeTab?.id, k.seq)
  }

  const runSnippet = async (command: string) => {
    setSnippetsOpen(false)
    let target = activeTab?.status === 'open' ? activeTab.id : undefined
    if (!target) target = (await openTab()) ?? undefined
    await write(target, `${command}\n`)
  }

  const clearBuffer = () => {
    if (!activeTab) return
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, buffer: '' } : t)))
    void write(activeTab.id, '\u000c')
  }

  const copyBuffer = async () => {
    if (!activeTab) return
    await Clipboard.setStringAsync(plainText(activeTab.buffer).slice(-8000))
    notify('Terminal output copied')
  }

  const paste = async () => {
    const text = await Clipboard.getStringAsync()
    if (text) setInput((v) => v + text)
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.bg, paddingBottom: active && keyboard ? Math.max(0, keyboard - below) : bottomSpace }}>
      <View style={[styles.header, { paddingHorizontal: gutter, paddingTop: size === 'compact' ? space.md : space.xl }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabStrip} style={{ flex: 1 }}>
          {tabs.map((t) => {
            const on = activeTab?.id === t.id
            return (
              <View key={t.id} style={[styles.tab, { backgroundColor: on ? p.raised : 'transparent', borderColor: on ? p.hairlineStrong : 'transparent' }]}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityLabel={`Shell ${t.index}`}
                  accessibilityState={{ selected: on }}
                  hitSlop={8}
                  onPress={() => setActiveId(t.id)}
                  style={styles.tabLabel}
                >
                <View style={[styles.tabDot, { backgroundColor: t.status === 'open' ? p.positive : t.status === 'opening' ? p.accent : p.textMuted }]} />
                <T variant="caption" mono weight={on ? 'medium' : 'regular'} tone={on ? 'primary' : 'secondary'}>
                  sh {t.index}
                </T>
                </Pressable>
                {tabs.length > 1 ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Close shell ${t.index}`} hitSlop={10} onPress={() => void closeTab(t.id)}>
                    <X size={14} color={p.textMuted} strokeWidth={1.75} />
                  </Pressable>
                ) : null}
              </View>
            )
          })}
          <IconButton icon={Plus} label="New shell" size={36} onPress={() => void openTab()} />
        </ScrollView>
        <IconButton icon={BookMarked} label="Snippets" onPress={() => setSnippetsOpen(true)} />
        {size !== 'compact' ? (
          <>
            <IconButton icon={AArrowDown} label="Smaller text" disabled={fontSize <= 10} onPress={() => setPrefs({ terminalFontSize: Math.max(10, fontSize - 1) })} />
            <IconButton icon={AArrowUp} label="Larger text" disabled={fontSize >= 20} onPress={() => setPrefs({ terminalFontSize: Math.min(20, fontSize + 1) })} />
            <IconButton icon={Copy} label="Copy output" onPress={() => void copyBuffer()} />
          </>
        ) : null}
        <IconButton icon={Eraser} label="Clear screen" onPress={clearBuffer} />
      </View>

      <View style={[styles.paneWrap, { paddingHorizontal: gutter }]}>
        <Pressable onLayout={(e) => setPane({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} style={[styles.pane, { backgroundColor: p.terminalBg, borderColor: p.hairline }]} onPress={() => inputRef.current?.focus()} onLongPress={() => void copyBuffer()} accessibilityLabel="Terminal output">
          <ScrollView
            ref={scrollRef}
            onContentSizeChange={() => active && scrollRef.current?.scrollToEnd({ animated: false })}
            contentContainerStyle={{ padding: space.md }}
            keyboardShouldPersistTaps="handled"
          >
            {activeTab ? (
              <TerminalText buffer={activeTab.buffer || (activeTab.status === 'opening' ? `Opening shell on ${session?.host}…` : '')} fontSize={fontSize} />
            ) : (
              <T style={{ fontFamily: font.mono, fontSize, color: p.terminalMuted }}>No shell open. Tap + to start one.</T>
            )}
            {activeTab?.status === 'closed' ? (
              <T style={{ fontFamily: font.mono, fontSize: 12, color: p.terminalMuted, marginTop: space.sm }}>[shell closed]</T>
            ) : null}
          </ScrollView>
        </Pressable>
      </View>

      <View style={[styles.bottom, { paddingHorizontal: gutter, borderTopColor: p.hairline, backgroundColor: p.bg }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs }}>
          {KEYS.map((k) => (
            <Keycap
              key={k.label}
              label={k.label}
              accessibilityLabel={k.a11y}
              active={(k.mod === 'ctrl' && ctrl) || (k.mod === 'alt' && alt)}
              wide={k.label.length > 2}
              onPress={() => void pressKey(k)}
            />
          ))}
          <Keycap label="paste" wide onPress={() => void paste()} accessibilityLabel="Paste clipboard" />
        </ScrollView>
        <View style={[styles.inputRow, { backgroundColor: p.raised, borderColor: ctrl || alt ? p.accent : p.hairline }]}>
          <T mono tone="accent" variant="label">
            {ctrl ? '^' : alt ? 'M-' : '$'}
          </T>
          <TextInput
            ref={inputRef}
            value={input}
            onChangeText={setInput}
            placeholder={activeTab?.status === 'open' ? 'Type a command' : 'Shell not ready'}
            placeholderTextColor={p.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="send"
            keyboardAppearance={p.mode}
            smartInsertDelete={false}
            blurOnSubmit={false}
            onSubmitEditing={() => void submit()}
            selectionColor={p.accent}
            cursorColor={p.accent}
            style={[styles.input, { color: p.text, fontFamily: font.mono }]}
          />
          <IconButton icon={SendHorizontal} label="Send command" size={36} tone="accent" disabled={!activeTab} onPress={() => void submit()} />
        </View>
      </View>

      <Sheet visible={snippetsOpen} onClose={() => setSnippetsOpen(false)} title="Snippets" subtitle="Tap to run in the current shell">
        <View>
          {prefs.snippets.map((s, i) => (
            <View key={s.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow
                title={s.label}
                subtitle={s.command}
                monoSubtitle
                onPress={() => void runSnippet(s.command)}
                trailing={<IconButton icon={Trash2} label={`Delete ${s.label}`} size={36} tone="muted" onPress={() => removeSnippet(s.id)} />}
              />
            </View>
          ))}
        </View>
        <Section title="Add snippet">
          <Input value={newLabel} onChangeText={setNewLabel} placeholder="Name, like Restart nginx" autoCapitalize="sentences" />
          <Input value={newCommand} onChangeText={setNewCommand} placeholder="systemctl restart nginx" mono />
          <Button
            label="Add"
            variant="secondary"
            disabled={!newCommand.trim()}
            onPress={() => {
              addSnippet(newLabel, newCommand)
              setNewLabel('')
              setNewCommand('')
            }}
          />
        </Section>
        {size === 'compact' ? (
          <Section title="Text size" meta={`${fontSize}px`}>
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <Button label="Smaller" icon={AArrowDown} disabled={fontSize <= 10} onPress={() => setPrefs({ terminalFontSize: Math.max(10, fontSize - 1) })} flex />
              <Button label="Larger" icon={AArrowUp} disabled={fontSize >= 20} onPress={() => setPrefs({ terminalFontSize: Math.min(20, fontSize + 1) })} flex />
            </View>
            <Button label="Copy output" icon={Copy} variant="ghost" onPress={() => void copyBuffer()} />
          </Section>
        ) : null}
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  tabLabel: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: '100%' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingBottom: space.md },
  tabStrip: { alignItems: 'center', gap: space.xs, paddingRight: space.sm },
  tab: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 36, paddingHorizontal: space.md, borderRadius: radius.control, borderWidth: 1 },
  tabDot: { width: 6, height: 6, borderRadius: 1.5 },
  paneWrap: { flex: 1 },
  pane: { flex: 1, borderRadius: radius.card, borderWidth: 1, overflow: 'hidden' },
  bottom: { gap: space.sm, paddingTop: space.md, paddingBottom: space.md },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 48, borderRadius: radius.control, borderWidth: 1, paddingLeft: space.md, paddingRight: space.xs },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
})
