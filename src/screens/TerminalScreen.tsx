import React, { useEffect, useRef, useState } from 'react'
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
import { Plus, SendHorizontal, X } from 'lucide-react-native'
import { sshClient } from '../services/sshClient'
import { useLockinStore } from '../store/useLockinStore'

interface TerminalTab {
  id: string
  title: string
  buffer: string
}

// Strip ANSI color/control escape sequences for crisp monochrome terminal readability
function cleanAnsi(raw: string): string {
  return raw
    .replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '')
    .replace(/\u001b\][^\u0007]*(\u0007|\u001b\\)/g, '')
    .replace(/\r/g, '')
}

export function TerminalScreen() {
  const palette = useLockinStore((s) => s.palette)
  const session = useLockinStore((s) => s.session)
  const terminalFontSize = useLockinStore((s) => s.terminalFontSize)

  const [tabs, setTabs] = useState<TerminalTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [commandInput, setCommandInput] = useState('')
  const [ctrlArmed, setCtrlArmed] = useState(false)
  const [altArmed, setAltArmed] = useState(false)

  const scrollRef = useRef<ScrollView>(null)
  const tabCounterRef = useRef(0)

  const openNewTab = async () => {
    if (!session) return
    tabCounterRef.current += 1
    const id = `term-${Date.now()}-${tabCounterRef.current}`
    const title = `Terminal #${tabCounterRef.current} (${session.username})`
    setTabs((prev) => [...prev, { id, title, buffer: `Connecting shell on ${session.host}...\n` }])
    setActiveTabId(id)
    try {
      await sshClient.openShell(session.sessionId, id, 80, 28)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open shell.'
      setTabs((prev) =>
        prev.map((t) => (t.id === id ? { ...t, buffer: `${t.buffer}[error] ${msg}\n` } : t)),
      )
    }
  }

  const closeTab = async (tabId: string) => {
    await sshClient.closeShell(tabId)
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId)
      if (activeTabId === tabId) {
        setActiveTabId(next[0]?.id ?? null)
      }
      return next
    })
  }

  // Open initial terminal tab on mount
  useEffect(() => {
    if (session && tabs.length === 0) {
      void openNewTab()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.sessionId])

  // Subscribe to native PTY stdout events
  useEffect(() => {
    const sub = sshClient.onShellOutput(({ tabId, data }) => {
      const cleaned = cleanAnsi(data)
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t
          const combined = t.buffer + cleaned
          const trimmed = combined.length > 24000 ? combined.slice(-24000) : combined
          return { ...t, buffer: trimmed }
        }),
      )
    })
    return () => sub.remove()
  }, [])

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null

  const sendRaw = async (data: string) => {
    if (!activeTab) return
    try {
      await sshClient.writeShell(activeTab.id, data)
    } catch {
      // ignore closed shell write
    }
  }

  const handleSubmitCommand = async () => {
    if (!activeTab) return
    let payload = commandInput
    if (ctrlArmed && payload.length === 1) {
      const code = payload.toUpperCase().charCodeAt(0) - 64
      if (code >= 1 && code <= 26) {
        await sendRaw(String.fromCharCode(code))
        setCommandInput('')
        setCtrlArmed(false)
        return
      }
    }
    if (altArmed && payload.length > 0) {
      payload = `\u001b${payload}`
      setAltArmed(false)
    }
    await sendRaw(`${payload}\n`)
    setCommandInput('')
  }

  const handleAccessoryKey = async (key: string) => {
    void Haptics.selectionAsync()
    switch (key) {
      case 'Esc':
        await sendRaw('\u001b')
        break
      case 'Tab':
        await sendRaw('\t')
        break
      case 'Ctrl':
        setCtrlArmed((v) => !v)
        break
      case 'Alt':
        setAltArmed((v) => !v)
        break
      case 'Up':
        await sendRaw('\u001b[A')
        break
      case 'Down':
        await sendRaw('\u001b[B')
        break
      case '|':
        setCommandInput((prev) => `${prev}|`)
        break
      case '/':
        setCommandInput((prev) => `${prev}/`)
        break
      case 'Ctrl+C':
        await sendRaw('\u0003')
        break
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header & Multi-Tab Bar (matches 02-terminal.jpg) */}
      <View style={[styles.topSection, { borderBottomColor: palette.border }]}>
        <Text style={[styles.brandSmall, { color: palette.ink }]}>lock in</Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabStrip}
        >
          {tabs.map((tab) => {
            const active = activeTab?.id === tab.id
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveTabId(tab.id)}
                style={[
                  styles.termTab,
                  active && { borderBottomWidth: 2, borderBottomColor: palette.ink },
                ]}
              >
                <Text
                  style={[
                    styles.termTabText,
                    { color: active ? palette.ink : palette.inkMuted, fontWeight: active ? '600' : '500' },
                  ]}
                >
                  {tab.title}
                </Text>
                {tabs.length > 1 && (
                  <Pressable onPress={() => void closeTab(tab.id)} hitSlop={8}>
                    <X size={13} color={palette.inkMuted} />
                  </Pressable>
                )}
              </Pressable>
            )
          })}

          <Pressable
            onPress={() => void openNewTab()}
            style={styles.newTabBtn}
          >
            <Plus size={14} color={palette.inkMuted} />
            <Text style={[styles.termTabText, { color: palette.inkMuted }]}>New Tab</Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* Dark Graphite Terminal Surface */}
      <View style={[styles.terminalSurface, { backgroundColor: palette.terminalBg }]}>
        <ScrollView
          ref={scrollRef}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={styles.terminalScroll}
        >
          <Text
            selectable
            style={[
              styles.terminalOutput,
              { color: palette.terminalInk, fontSize: terminalFontSize, lineHeight: terminalFontSize * 1.55 },
            ]}
          >
            {activeTab?.buffer || 'No active terminal tab.'}
          </Text>
        </ScrollView>

        {/* Direct Command Input Row */}
        <View style={styles.inputBar}>
          <Text style={styles.promptChar}>$</Text>
          <TextInput
            value={commandInput}
            onChangeText={setCommandInput}
            onSubmitEditing={() => void handleSubmitCommand()}
            placeholder="Type command..."
            placeholderTextColor="#666873"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            style={[styles.cmdInput, { fontSize: terminalFontSize + 1 }]}
          />
          <Pressable
            onPress={() => void handleSubmitCommand()}
            style={styles.sendBtn}
          >
            <SendHorizontal size={15} color="#ECECF0" />
          </Pressable>
        </View>
      </View>

      {/* Touch-Friendly Keyboard Accessory Bar */}
      <View style={[styles.accessoryWrap, { backgroundColor: palette.bg, borderTopColor: palette.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.accessoryRow}
        >
          {['Esc', 'Tab', 'Ctrl', 'Alt', 'Up', 'Down', '|', '/', 'Ctrl+C'].map((key) => {
            const armed = (key === 'Ctrl' && ctrlArmed) || (key === 'Alt' && altArmed)
            return (
              <Pressable
                key={key}
                onPress={() => void handleAccessoryKey(key)}
                style={[
                  styles.accChip,
                  {
                    backgroundColor: armed ? palette.ink : palette.card,
                    borderColor: armed ? palette.ink : palette.borderStrong,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.accLabel,
                    { color: armed ? palette.bg : palette.ink },
                  ]}
                >
                  {key}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topSection: {
    paddingHorizontal: 16,
    paddingTop: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandSmall: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  tabStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  termTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 9,
  },
  termTabText: {
    fontSize: 13,
  },
  newTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingBottom: 9,
  },
  terminalSurface: {
    flex: 1,
  },
  terminalScroll: {
    padding: 14,
    paddingBottom: 24,
  },
  terminalOutput: {
    fontFamily: 'monospace',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.10)',
    backgroundColor: '#16171C',
    gap: 8,
  },
  promptChar: {
    color: '#8E909C',
    fontFamily: 'monospace',
    fontSize: 14,
    fontWeight: '700',
  },
  cmdInput: {
    flex: 1,
    color: '#F5F5F7',
    fontFamily: 'monospace',
    paddingVertical: 4,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessoryWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  accessoryRow: {
    paddingHorizontal: 12,
    gap: 7,
    alignItems: 'center',
  },
  accChip: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  accLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
})
