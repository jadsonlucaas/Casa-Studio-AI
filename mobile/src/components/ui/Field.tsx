import type { ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { space } from '@/theme'
import { AppText } from './AppText'

/** Rótulo visível + controle + mensagem de erro/ajuda (rótulo nunca é só placeholder). */
export function Field({
  label,
  hint,
  error,
  children,
  style,
}: {
  label: string
  hint?: string
  error?: string | null
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[styles.field, style]}>
      <AppText variant="label" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      {children}
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="subtle">
          {hint}
        </AppText>
      ) : null}
    </View>
  )
}

/** Linha de campos lado a lado (quebra para coluna única quando necessário). */
export function FieldRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>
}

const styles = StyleSheet.create({
  field: { gap: space.xs, flex: 1, minWidth: 120 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
})
