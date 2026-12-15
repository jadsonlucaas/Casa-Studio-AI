import type { ComponentType, ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Animated, StyleSheet, View, type DimensionValue } from 'react-native'
import { AlertTriangle, type LucideProps } from 'lucide-react-native'
import { radius, space, useTheme } from '@/theme'
import { AppText } from './AppText'
import { Button } from './Button'

/** Estado vazio com ação clara (nunca uma tela em branco). */
export function EmptyState({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon: ComponentType<LucideProps>
  title: string
  message?: string
  action?: ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.center}>
      <View style={[styles.iconWrap, { backgroundColor: colors.accentSoft }]}>
        <Icon size={26} color={colors.accent} />
      </View>
      <AppText variant="title" align="center">
        {title}
      </AppText>
      {message ? (
        <AppText variant="footnote" tone="muted" align="center" style={{ maxWidth: 320 }}>
          {message}
        </AppText>
      ) : null}
      {action}
    </View>
  )
}

export function ErrorState({
  title = 'Algo não saiu como esperado',
  message,
  onRetry,
}: {
  title?: string
  message?: string
  onRetry?: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.center} accessibilityLiveRegion="assertive">
      <View style={[styles.iconWrap, { backgroundColor: colors.dangerSoft }]}>
        <AlertTriangle size={26} color={colors.danger} />
      </View>
      <AppText variant="title" align="center">
        {title}
      </AppText>
      {message ? (
        <AppText variant="footnote" tone="muted" align="center" style={{ maxWidth: 340 }}>
          {message}
        </AppText>
      ) : null}
      {onRetry ? <Button label="Tentar novamente" onPress={onRetry} variant="secondary" /> : null}
    </View>
  )
}

export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={colors.accent} />
      <AppText variant="footnote" tone="muted">
        {label}
      </AppText>
    </View>
  )
}

/** Bloco de carregamento progressivo (skeleton) com pulsação suave. */
export function Skeleton({ width = '100%', height = 16, style }: { width?: DimensionValue; height?: number; style?: object }) {
  const { colors } = useTheme()
  const [v] = useState(() => new Animated.Value(0.5))
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [v])
  return <Animated.View style={[{ width, height, borderRadius: radius.sm, backgroundColor: colors.border, opacity: v }, style]} />
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md },
  iconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
})
