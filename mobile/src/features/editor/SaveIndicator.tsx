import { StyleSheet, View } from 'react-native'
import { useProjectStore } from '@/stores/projectStore'
import { space, useTheme } from '@/theme'
import { AppText } from '@/components/ui'

/** Status do salvamento automático local (equivalente ao rodapé da web). */
export function SaveIndicator() {
  const { colors } = useTheme()
  const state = useProjectStore((s) => s.saveState)
  const at = useProjectStore((s) => s.lastSavedAt)
  const map = {
    salvo: {
      c: colors.existing,
      t: at ? `Salvo às ${new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Salvo',
    },
    pendente: { c: colors.provisional, t: 'Alterações pendentes' },
    salvando: { c: colors.accent, t: 'Salvando…' },
    erro: { c: colors.danger, t: 'Falha ao salvar' },
  }[state]
  return (
    <View style={styles.row} accessibilityLiveRegion="polite" accessibilityLabel={map.t}>
      <View style={[styles.dot, { backgroundColor: map.c }]} />
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {map.t}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dot: { width: 7, height: 7, borderRadius: 4 },
})
