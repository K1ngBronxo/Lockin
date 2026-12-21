import React, { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { DynamicIsland } from './src/components/DynamicIsland'
import { LiquidGlassBar } from './src/components/LiquidGlassBar'
import { ConnectScreen } from './src/screens/ConnectScreen'
import { FilesScreen } from './src/screens/FilesScreen'
import { LiveComputeScreen } from './src/screens/LiveComputeScreen'
import { SettingsScreen } from './src/screens/SettingsScreen'
import { TerminalScreen } from './src/screens/TerminalScreen'
import { sshClient } from './src/services/sshClient'
import { useLockinStore } from './src/store/useLockinStore'

function LockinShell() {
  const palette = useLockinStore((s) => s.palette)
  const theme = useLockinStore((s) => s.theme)
  const session = useLockinStore((s) => s.session)
  const activeTab = useLockinStore((s) => s.activeTab)
  const hydrate = useLockinStore((s) => s.hydrate)
  const refreshLatency = useLockinStore((s) => s.refreshLatency)
  const updateUploadProgress = useLockinStore((s) => s.updateUploadProgress)

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  // Subscribe to native SFTP upload progress events for the Dynamic Island
  useEffect(() => {
    const sub = sshClient.onUploadProgress((ev) => {
      updateUploadProgress(
        ev.transferId,
        ev.bytesSent,
        ev.totalBytes,
        ev.percent,
        ev.speedBytesPerSec,
      )
    })
    return () => sub.remove()
  }, [updateUploadProgress])

  // Keep SSH latency fresh in the Dynamic Island
  useEffect(() => {
    if (!session) return
    const timer = setInterval(() => {
      void refreshLatency()
    }, 15000)
    return () => clearInterval(timer)
  }, [session, refreshLatency])

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} translucent backgroundColor="transparent" />

      <DynamicIsland />

      <View style={styles.content}>
        {!session ? (
          <ConnectScreen />
        ) : activeTab === 'files' ? (
          <FilesScreen />
        ) : activeTab === 'terminal' ? (
          <TerminalScreen />
        ) : activeTab === 'live' ? (
          <LiveComputeScreen />
        ) : (
          <SettingsScreen />
        )}
      </View>

      {session ? <LiquidGlassBar /> : null}
    </View>
  )
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LockinShell />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
})
