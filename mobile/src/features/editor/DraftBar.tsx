import { StyleSheet, View } from 'react-native'
import { AppText, Button } from '@/components/ui'
import { useUIStore } from '@/stores/uiStore'
import { elevation, radius, space, useTheme } from '@/theme'
import { finishRoom } from './useDraftTools'

const HINT = {
  wall: ['Toque no ponto inicial da parede.', 'Toque no próximo ponto. As paredes são encadeadas.'],
  room: ['Toque nos cantos do ambiente.', 'Continue tocando nos cantos. Toque no primeiro ponto para fechar.'],
  measure: ['Toque no primeiro ponto da medição.', 'Toque no segundo ponto.'],
} as const

/** Instruções e ações das ferramentas de desenho por toque. */
export function DraftBar() {
  const { colors } = useTheme()
  const tool = useUIStore((s) => s.tool)
  const draft = useUIStore((s) => s.draft)
  const setTool = useUIStore((s) => s.setTool)
  const setDraft = useUIStore((s) => s.setDraft)
  if (tool === 'select') return null
  const hint = HINT[tool][draft.length ? 1 : 0]
  return (
    <View
      style={[styles.bar, elevation.md, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
      accessibilityLiveRegion="polite"
    >
      <AppText variant="footnote" style={{ flex: 1 }}>
        {hint}
      </AppText>
      {tool === 'room' && draft.length >= 3 && <Button size="sm" label="Fechar" onPress={() => finishRoom()} />}
      {draft.length > 0 && tool !== 'room' && <Button size="sm" variant="secondary" label="Recomeçar" onPress={() => setDraft([])} />}
      <Button size="sm" variant="ghost" label="Concluir" onPress={() => setTool('select')} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
})
