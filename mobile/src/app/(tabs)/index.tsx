import { router } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronDown, Hand, Redo2, Undo2, X } from 'lucide-react-native'
import { AppText, IconButton, ToastHost } from '@/components/ui'
import { DraftBar } from '@/features/editor/DraftBar'
import { PlanCanvas } from '@/features/editor/PlanCanvas'
import { PlanToolbar } from '@/features/editor/PlanToolbar'
import { SaveIndicator } from '@/features/editor/SaveIndicator'
import { SelectionCard } from '@/features/editor/SelectionCard'
import { Inspector } from '@/features/inspector/Inspector'
import { useResponsive } from '@/hooks/useResponsive'
import { usePrefsStore } from '@/stores/prefsStore'
import { selectCanRedo, selectCanUndo, useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { elevation, radius, space, useTheme } from '@/theme'

/** Tela principal: planta 2D. No tablet, o painel de propriedades fica fixo à direita. */
export default function PlanScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { isTablet, width } = useResponsive()
  const project = useProjectStore((s) => s.project)
  const canUndo = useProjectStore(selectCanUndo)
  const canRedo = useProjectStore(selectCanRedo)
  const undo = useProjectStore((s) => s.undo)
  const redo = useProjectStore((s) => s.redo)
  const selection = useUIStore((s) => s.selection)
  const showHint = usePrefsStore((s) => s.showGestureHint)
  const dismissHint = usePrefsStore((s) => s.dismissGestureHint)
  const panelWidth = Math.min(420, Math.max(340, width * 0.34))

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View
        style={[styles.header, { paddingTop: insets.top + space.xs, backgroundColor: colors.surface, borderBottomColor: colors.border }]}
      >
        <Pressable
          style={styles.titleBtn}
          onPress={() => router.push('/projects')}
          accessibilityRole="button"
          accessibilityLabel={`Projeto ${project?.name ?? ''}. Toque para trocar de projeto`}
          testID="project-switcher"
        >
          <View style={[styles.logo, { backgroundColor: colors.accent }]}>
            <AppText variant="caption" weight="800" style={{ color: colors.accentFg }}>
              CS
            </AppText>
          </View>
          <View style={{ flexShrink: 1 }}>
            <View style={styles.titleRow}>
              <AppText variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
                {project?.name ?? 'Casa Studio AI'}
              </AppText>
              <ChevronDown size={16} color={colors.textMuted} />
            </View>
            <SaveIndicator />
          </View>
        </Pressable>
        <IconButton icon={Undo2} label="Desfazer" onPress={undo} disabled={!canUndo} testID="undo" />
        <IconButton icon={Redo2} label="Refazer" onPress={redo} disabled={!canRedo} testID="redo" />
      </View>

      <View style={styles.body}>
        <View style={styles.canvasWrap}>
          <PlanCanvas />
          {showHint && (
            <View style={[styles.hint, elevation.sm, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
              <Hand size={18} color={colors.accent} />
              <AppText variant="footnote" style={{ flex: 1 }}>
                Toque para selecionar. Arraste um item selecionado para movê-lo. Use dois dedos para aproximar e deslocar a planta.
              </AppText>
              <IconButton icon={X} label="Dispensar dica" onPress={dismissHint} size={36} />
            </View>
          )}
          <View style={[styles.bottomStack, { paddingBottom: space.md }]} pointerEvents="box-none">
            <DraftBar />
            {!isTablet && <SelectionCard />}
            <View style={styles.toolbarRow} pointerEvents="box-none">
              <PlanToolbar />
            </View>
          </View>
          <ToastHost bottomOffset={isTablet ? 64 : selection ? 190 : 64} />
        </View>
        {isTablet && (
          <View style={[styles.panel, { width: panelWidth, backgroundColor: colors.surface, borderLeftColor: colors.border }]}>
            <ScrollView
              contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
              keyboardShouldPersistTaps="handled"
            >
              <Inspector selection={selection} onDeleted={() => useUIStore.getState().clearSelection()} />
            </ScrollView>
          </View>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: space.xs,
  },
  titleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  logo: { width: 32, height: 32, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, flexDirection: 'row' },
  canvasWrap: { flex: 1 },
  bottomStack: { position: 'absolute', left: space.md, right: space.md, bottom: 0, gap: space.sm },
  toolbarRow: { alignItems: 'center' },
  hint: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    right: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 560,
    alignSelf: 'center',
  },
  panel: { borderLeftWidth: StyleSheet.hairlineWidth },
})
