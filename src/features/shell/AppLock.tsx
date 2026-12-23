import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform, StyleSheet, View } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { ScanFace } from 'lucide-react-native'
import { useTheme } from '../../theme/useTheme'
import { space } from '../../theme/tokens'
import { useLockinStore } from '../../store/useLockinStore'
import { Button, T } from '../../ui'
import { Mark } from './Wordmark'

/** Face ID, Touch ID or the device passcode. */
export async function authenticate(reason: string): Promise<boolean> {
  if (Platform.OS === 'web') return true
  const res = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel' })
  return res.success
}

/**
 * Covers the app until the owner unlocks it. Also covers it in the app
 * switcher. Shells and transfers keep running underneath.
 */
export function AppLock() {
  const p = useTheme()
  const enabled = useLockinStore((s) => s.prefs.appLock)
  const locked = useLockinStore((s) => s.locked)
  const setLocked = useLockinStore((s) => s.setLocked)
  const [away, setAway] = useState(false)
  const asking = useRef(false)
  /** One automatic prompt per lock, so cancelling does not ask forever. */
  const asked = useRef(false)

  const unlock = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    try {
      if (await authenticate('Unlock your servers')) setLocked(false)
    } catch {
      // Stay locked. The button asks again.
    } finally {
      asking.current = false
    }
  }, [setLocked])

  useEffect(() => {
    if (!enabled) return
    const sub = AppState.addEventListener('change', (s) => {
      // "inactive" is also the state behind the Face ID prompt itself.
      if (s === 'background') {
        asked.current = false
        setLocked(true)
      }
      setAway(s !== 'active')
    })
    return () => sub.remove()
  }, [enabled, setLocked])

  useEffect(() => {
    if (!enabled || !locked || away || asked.current) return
    asked.current = true
    void unlock()
  }, [enabled, locked, away, unlock])

  if (!enabled || (!locked && !away)) return null
  return (
    <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: p.bg }]} accessibilityViewIsModal>
      <Mark size={64} />
      {locked ? (
        <>
          <T variant="title" weight="semibold">
            Locked in
          </T>
          <Button label="Unlock" icon={ScanFace} variant="accent" onPress={() => void unlock()} style={{ minWidth: 180 }} />
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', gap: space.xl, zIndex: 100 },
})
