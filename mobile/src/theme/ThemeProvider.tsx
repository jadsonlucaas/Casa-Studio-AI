import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useColorScheme } from 'react-native'
import { usePrefsStore } from '@/stores/prefsStore'
import { darkColors, lightColors, type ColorScheme } from './tokens'

export interface Theme {
  dark: boolean
  colors: ColorScheme
}

const ThemeContext = createContext<Theme>({ dark: false, colors: lightColors })

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const pref = usePrefsStore((s) => s.theme)
  const dark = pref === 'system' ? system === 'dark' : pref === 'dark'
  const value = useMemo<Theme>(() => ({ dark, colors: dark ? darkColors : lightColors }), [dark])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
