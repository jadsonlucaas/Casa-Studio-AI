import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type ThemePreference = 'system' | 'light' | 'dark'

interface PrefsState {
  theme: ThemePreference
  /** Feedback tátil em seleções e encaixes. */
  haptics: boolean
  /** Mostra a dica inicial de gestos da planta. */
  showGestureHint: boolean
  setTheme: (t: ThemePreference) => void
  setHaptics: (b: boolean) => void
  dismissGestureHint: () => void
}

/** Preferências de interface (não fazem parte do projeto), guardadas no AsyncStorage. */
export const usePrefsStore = create<PrefsState>()(
  persist(
    (set) => ({
      theme: 'system',
      haptics: true,
      showGestureHint: true,
      setTheme: (theme) => set({ theme }),
      setHaptics: (haptics) => set({ haptics }),
      dismissGestureHint: () => set({ showGestureHint: false }),
    }),
    { name: 'casa-prefs', storage: createJSONStorage(() => AsyncStorage), version: 1 },
  ),
)
