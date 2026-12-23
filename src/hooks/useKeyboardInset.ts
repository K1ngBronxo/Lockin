import { useEffect, useState } from 'react'
import { Keyboard, LayoutAnimation, Platform } from 'react-native'

/** Keyboard height from the bottom of the screen. iOS only: Android resizes the window. */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'ios') return
    const update = (next: number, duration: number) => {
      if (duration > 0) {
        LayoutAnimation.configureNext({ duration, update: { duration, type: LayoutAnimation.Types.keyboard } })
      }
      setInset(next)
    }
    const show = Keyboard.addListener('keyboardWillShow', (e) => update(e.endCoordinates.height, e.duration))
    const hide = Keyboard.addListener('keyboardWillHide', (e) => update(0, e.duration))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return inset
}
