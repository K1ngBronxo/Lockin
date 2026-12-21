import { useEffect, useRef } from 'react'
import { BackHandler, type NativeEventSubscription } from 'react-native'

type Entry = { id: number; priority: number; fn: () => boolean }

const stack: Entry[] = []
let seq = 0
let sub: NativeEventSubscription | null = null

function ensureListener() {
  if (sub) return
  sub = BackHandler.addEventListener('hardwareBackPress', () => {
    const ordered = [...stack].sort((a, b) => b.priority - a.priority || b.id - a.id)
    for (const e of ordered) {
      if (e.fn()) return true
    }
    return false
  })
}

/**
 * Android hardware back. Handlers with higher priority run first; within a
 * priority the most recently enabled runs first. Return true to consume.
 * Screens use priority 10, the app shell uses 0 as a fallback.
 */
export function useBackHandler(enabled: boolean, handler: () => boolean, priority = 10) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!enabled) return
    ensureListener()
    seq += 1
    const entry: Entry = { id: seq, priority, fn: () => ref.current() }
    stack.push(entry)
    return () => {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
    }
  }, [enabled, priority])
}
