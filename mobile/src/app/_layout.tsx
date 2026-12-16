import { useEffect } from 'react'
import { Stack, SplashScreen } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { ErrorState, LoadingState } from '@/components/ui'
import { useBootstrap } from '@/hooks/useBootstrap'
import { AppProviders } from '@/providers/AppProviders'
import { useTheme } from '@/theme'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

export { ErrorBoundary } from 'expo-router'

function RootNavigator() {
  const { colors, dark } = useTheme()
  const boot = useBootstrap()

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined)
  }, [colors.bg])

  useEffect(() => {
    if (boot.status !== 'loading') void SplashScreen.hideAsync().catch(() => undefined)
  }, [boot.status])

  if (boot.status === 'loading') return <LoadingState label="Abrindo seus projetos…" />
  if (boot.status === 'error')
    return (
      <ErrorState
        title="Não foi possível abrir o armazenamento local"
        message={`Seus dados continuam no aparelho. Detalhe: ${boot.error}`}
        onRetry={boot.retry}
      />
    )

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.accent,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="projects" options={{ title: 'Projetos', presentation: 'modal' }} />
        <Stack.Screen name="element/[type]/[id]" options={{ title: 'Propriedades' }} />
        <Stack.Screen name="elements" options={{ title: 'Elementos do projeto' }} />
        <Stack.Screen name="photo/[id]" options={{ title: 'Fotografia' }} />
        <Stack.Screen name="about" options={{ title: 'Sobre e privacidade' }} />
        <Stack.Screen name="account" options={{ title: 'Conta e sincronização' }} />
      </Stack>
    </>
  )
}

export default function RootLayout() {
  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  )
}
