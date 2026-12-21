import React, { useEffect } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import * as NavigationBar from 'expo-navigation-bar'
import { useFonts } from 'expo-font'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular'
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from './src/theme/useTheme'
import { useLayout } from './src/hooks/useLayout'
import { useBackHandler } from './src/hooks/useBackHandler'
import { useLockinStore, type TabKey } from './src/store/useLockinStore'
import { sshClient } from './src/services/sshClient'
import { StatusStrip } from './src/features/status/StatusStrip'
import { ActivitySheet } from './src/features/status/ActivitySheet'
import { BottomBar, Rail, Sidebar } from './src/features/shell/Navigation'
import { ConnectScreen } from './src/features/connect/ConnectScreen'
import { FilesScreen } from './src/features/files/FilesScreen'
import { TerminalScreen } from './src/features/terminal/TerminalScreen'
import { MonitorScreen } from './src/features/monitor/MonitorScreen'
import { SettingsScreen } from './src/features/settings/SettingsScreen'

/**
 * All workspace screens stay mounted; inactive ones are hidden. This keeps the
 * current folder, terminal tabs and scroll positions when switching tabs.
 */
function Workspace() {
  const activeTab = useLockinStore((s) => s.activeTab)
  const screens: Array<[TabKey, React.ReactNode]> = [
    ['files', <FilesScreen key="files" active={activeTab === 'files'} />],
    ['terminal', <TerminalScreen key="terminal" active={activeTab === 'terminal'} />],
    ['monitor', <MonitorScreen key="monitor" active={activeTab === 'monitor'} />],
    ['settings', <SettingsScreen key="settings" active={activeTab === 'settings'} />],
  ]
  return (
    <View style={{ flex: 1 }}>
      {screens.map(([key, node]) => (
        <View key={key} style={[StyleSheet.absoluteFill, key !== activeTab && styles.hidden]} pointerEvents={key === activeTab ? 'auto' : 'none'}>
          {node}
        </View>
      ))}
    </View>
  )
}

function Shell() {
  const p = useTheme()
  const insets = useSafeAreaInsets()
  const { size } = useLayout()
  const session = useLockinStore((s) => s.session)
  const hydrate = useLockinStore((s) => s.hydrate)
  const refreshLatency = useLockinStore((s) => s.refreshLatency)
  const updateUploadProgress = useLockinStore((s) => s.updateUploadProgress)
  const activeTab = useLockinStore((s) => s.activeTab)
  const setActiveTab = useLockinStore((s) => s.setActiveTab)
  const sessionId = session?.sessionId

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(p.bg)
    if (Platform.OS === 'android') {
      void NavigationBar.setBackgroundColorAsync(p.sunken).catch(() => {})
      void NavigationBar.setButtonStyleAsync(p.mode === 'dark' ? 'light' : 'dark').catch(() => {})
    }
  }, [p])

  useEffect(() => {
    const sub = sshClient.onUploadProgress((ev) =>
      updateUploadProgress(ev.transferId, ev.bytesSent, ev.totalBytes, ev.percent, ev.speedBytesPerSec),
    )
    return () => sub.remove()
  }, [updateUploadProgress])

  // Keep latency fresh. Depends on the session id only, so latency updates do
  // not restart this timer.
  useEffect(() => {
    if (!sessionId) return
    void refreshLatency()
    const timer = setInterval(() => void refreshLatency(), 15000)
    return () => clearInterval(timer)
  }, [sessionId, refreshLatency])

  // Fallback back behavior: return to Files before leaving the app.
  useBackHandler(
    Boolean(session) && activeTab !== 'files',
    () => {
      setActiveTab('files')
      return true
    },
    0,
  )

  const statusBar = <StatusBar style={p.mode === 'dark' ? 'light' : 'dark'} translucent backgroundColor="transparent" />

  if (!session) {
    return (
      <View style={[styles.root, { backgroundColor: p.bg }]}>
        {statusBar}
        <ConnectScreen />
        <ActivitySheet />
      </View>
    )
  }

  const main = (
    <View style={{ flex: 1, paddingTop: size === 'compact' ? 0 : insets.top, paddingRight: insets.right }}>
      <StatusStrip />
      <Workspace />
    </View>
  )

  return (
    <View style={[styles.root, { backgroundColor: p.bg }]}>
      {statusBar}
      {size === 'compact' ? (
        <View style={{ flex: 1, paddingTop: insets.top }}>
          {main}
          <BottomBar />
        </View>
      ) : (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {size === 'medium' ? <Rail /> : <Sidebar />}
          <View style={{ flex: 1, paddingBottom: insets.bottom }}>{main}</View>
        </View>
      )}
      <ActivitySheet />
    </View>
  )
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
  })
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>{fontsLoaded ? <Shell /> : <View style={{ flex: 1, backgroundColor: '#141415' }} />}</SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hidden: { display: 'none' },
})
