import { StyleSheet, View } from 'react-native'
import { Maximize, MousePointer2, PenLine, Ruler, SquareDashedBottom, Tags } from 'lucide-react-native'
import { IconButton } from '@/components/ui'
import { useUIStore, type Tool } from '@/stores/uiStore'
import { elevation, radius, space, useTheme } from '@/theme'

const TOOLS: { tool: Tool; label: string; icon: typeof MousePointer2 }[] = [
  { tool: 'select', label: 'Selecionar e mover', icon: MousePointer2 },
  { tool: 'wall', label: 'Desenhar parede', icon: PenLine },
  { tool: 'room', label: 'Desenhar ambiente', icon: SquareDashedBottom },
  { tool: 'measure', label: 'Medir distância', icon: Ruler },
]

/** Paleta flutuante de ferramentas (equivalente à paleta inferior da web). */
export function PlanToolbar() {
  const { colors } = useTheme()
  const tool = useUIStore((s) => s.tool)
  const setTool = useUIStore((s) => s.setTool)
  const showDims = useUIStore((s) => s.showDimensions)
  const setShowDims = useUIStore((s) => s.setShowDimensions)
  const requestFit = useUIStore((s) => s.requestFit)
  return (
    <View
      style={[styles.bar, elevation.md, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
      accessibilityRole="toolbar"
    >
      {TOOLS.map((t) => (
        <IconButton
          key={t.tool}
          icon={t.icon}
          label={t.label}
          active={tool === t.tool}
          onPress={() => setTool(t.tool)}
          testID={`tool-${t.tool}`}
        />
      ))}
      <View style={[styles.sep, { backgroundColor: colors.border }]} />
      <IconButton
        icon={Tags}
        label={showDims ? 'Ocultar cotas' : 'Mostrar cotas'}
        active={showDims}
        onPress={() => setShowDims(!showDims)}
        testID="tool-dims"
      />
      <IconButton icon={Maximize} label="Enquadrar planta" onPress={requestFit} testID="tool-fit" />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.xs,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  sep: { width: StyleSheet.hairlineWidth, height: 24, marginHorizontal: space.xs },
})
