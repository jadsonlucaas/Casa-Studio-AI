import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { SlidersHorizontal } from 'lucide-react-native'
import { itemFootprintDepth, polygonArea, wallLength } from '@shared/domain/geometry'
import { findEntity } from '@shared/domain/operations'
import { isProvisional, type Item, type Opening, type Room, type Wall } from '@shared/domain/schema'
import { formatArea, formatLength } from '@shared/domain/units'
import { AppText, Badge, Button } from '@/components/ui'
import { InspectorActions, TYPE_LABEL } from '@/features/inspector/Inspector'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { elevation, radius, space, useTheme } from '@/theme'

/** Resumo do elemento selecionado (celular): ações rápidas e acesso às propriedades completas. */
export function SelectionCard() {
  const { colors } = useTheme()
  const project = useProjectStore((s) => s.project)
  const selection = useUIStore((s) => s.selection)
  const tool = useUIStore((s) => s.tool)
  if (!project || !selection || tool !== 'select') return null
  const e = findEntity(project, selection)
  if (!e) return null
  const u = project.settings.unit
  let summary = ''
  if (selection.type === 'item') {
    const it = e as Item
    summary = `${formatLength(it.width, u)} × ${formatLength(itemFootprintDepth(it), u)} · alt. ${formatLength(it.height, u)}`
  } else if (selection.type === 'wall') {
    const w = e as Wall
    summary = `${formatLength(wallLength(w), u)} · esp. ${formatLength(w.thickness, u)} · alt. ${formatLength(w.height, u)}`
  } else if (selection.type === 'opening') {
    const o = e as Opening
    summary = `${formatLength(o.width, u)} × ${formatLength(o.height, u)}${o.sillHeight ? ` · peitoril ${formatLength(o.sillHeight, u)}` : ''}`
  } else if (selection.type === 'room') {
    summary = formatArea(polygonArea((e as Room).polygon))
  }
  const prov = 'verification' in e && isProvisional(e)
  const planned = 'status' in e && e.status === 'planejado'
  return (
    <View
      style={[styles.card, elevation.md, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
      testID="selection-card"
    >
      <View style={styles.top}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="overline" tone="muted">
            {TYPE_LABEL[selection.type]}
          </AppText>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {e.name}
          </AppText>
          {summary ? (
            <AppText variant="footnote" tone="muted" numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>
              {summary}
            </AppText>
          ) : null}
        </View>
        <InspectorActions selection={selection} />
      </View>
      <View style={styles.bottom}>
        <View style={styles.badges}>
          {planned && <Badge tone="planned" label="Planejado" />}
          {prov && <Badge tone="provisional" label="Provisório" />}
          {selection.type === 'item' && (
            <AppText variant="caption" tone="subtle">
              Arraste para mover
            </AppText>
          )}
          {selection.type === 'opening' && (
            <AppText variant="caption" tone="subtle">
              Arraste ao longo da parede
            </AppText>
          )}
        </View>
        <Button
          size="sm"
          variant="soft"
          icon={SlidersHorizontal}
          label="Propriedades"
          onPress={() => router.push({ pathname: '/element/[type]/[id]', params: { type: selection.type, id: selection.id } })}
          testID="open-properties"
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: space.md, paddingLeft: space.lg, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1, flexWrap: 'wrap' },
})
