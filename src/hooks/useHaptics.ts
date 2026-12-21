import { Platform } from 'react-native'
import * as Haptics from 'expo-haptics'
import { useLockinStore } from '../store/useLockinStore'

export function haptic(kind: 'select' | 'light' | 'medium' | 'success' | 'error' = 'select') {
  if (Platform.OS === 'web' || !useLockinStore.getState().prefs.haptics) return
  switch (kind) {
    case 'select':
      void Haptics.selectionAsync()
      break
    case 'light':
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      break
    case 'medium':
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      break
    case 'success':
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      break
    case 'error':
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      break
  }
}
