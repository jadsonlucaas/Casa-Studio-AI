import { Alert, StyleSheet, View } from 'react-native'
import { Copy, Lock, LockOpen, MousePointerClick, RotateCw, Trash2 } from 'lucide-react-native'
import { findEntity, type EntityRef } from '@shared/domain/operations'
import type { Item, Measurement, Opening, Room, Wall } from '@shared/domain/schema'
import { AppText, EmptyState, IconButton } from '@/components/ui'
import { deleteEntity, duplicateEntity, rotateItem, toggleLock } from '@/features/editor/selectionActions'
import { useProjectStore } from '@/stores/projectStore'
import { space, useTheme } from '@/theme'
import { ItemInspector } from './ItemInspector'
import { MeasurementInspector, OpeningInspector, RoomInspector, WallInspector } from './StructureInspectors'

export const TYPE_LABEL: Record<EntityRef['type'], string> = {
  item: 'Móvel / objeto',
  wall: 'Parede',
  opening: 'Abertura',
  room: 'Ambiente',
  measurement: 'Medição',
}

/** Pede confirmação antes de excluir (operação destrutiva, embora possa ser desfeita). */
export function confirmDelete(ref: EntityRef, name: string, after?: () => void) {
  Alert.alert(
    'Excluir elemento?',
    `"${name}" será removido do projeto.${ref.type === 'wall' ? ' As portas e janelas desta parede também serão removidas.' : ''} Você pode desfazer em seguida.`,
    [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          deleteEntity(ref)
          after?.()
        },
      },
    ],
  )
}

/** Barra de ações rápidas do elemento (girar, duplicar, bloquear, excluir). */
export function InspectorActions({ selection, onDeleted }: { selection: EntityRef; onDeleted?: () => void }) {
  const project = useProjectStore((s) => s.project)
  const e = project ? findEntity(project, selection) : undefined
  if (!e) return null
  const locked = 'locked' in e && e.locked
  return (
    <View style={styles.actions}>
      {selection.type === 'item' && (
        <IconButton icon={RotateCw} label="Girar 90 graus" onPress={() => rotateItem(selection.id, 90)} testID="action-rotate" />
      )}
      {(selection.type === 'item' || selection.type === 'wall' || selection.type === 'opening') && (
        <IconButton icon={Copy} label="Duplicar" onPress={() => duplicateEntity(selection)} testID="action-duplicate" />
      )}
      {'locked' in e && (
        <IconButton
          icon={locked ? Lock : LockOpen}
          label={locked ? 'Desbloquear' : 'Bloquear'}
          active={locked}
          onPress={() => toggleLock(selection)}
          testID="action-lock"
        />
      )}
      <IconButton
        icon={Trash2}
        tone="danger"
        label="Excluir"
        onPress={() => confirmDelete(selection, e.name, onDeleted)}
        testID="action-delete"
      />
    </View>
  )
}

/** Painel de propriedades do elemento selecionado (tela no celular, painel lateral no tablet). */
export function Inspector({
  selection,
  showHeader = true,
  onDeleted,
}: {
  selection: EntityRef | null
  showHeader?: boolean
  onDeleted?: () => void
}) {
  const project = useProjectStore((s) => s.project)
  const { colors } = useTheme()
  if (!project) return null
  const e = selection ? findEntity(project, selection) : undefined
  if (!selection || !e) {
    return (
      <EmptyState
        icon={MousePointerClick}
        title="Nada selecionado"
        message="Toque em um ambiente, parede, porta, janela ou móvel na planta para ver e editar as propriedades."
      />
    )
  }
  return (
    <View style={{ gap: space.lg }}>
      {showHeader && (
        <View style={[styles.head, { borderBottomColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <AppText variant="overline" tone="muted">
              {TYPE_LABEL[selection.type]}
            </AppText>
            <AppText variant="title" numberOfLines={2}>
              {e.name}
            </AppText>
          </View>
          <InspectorActions selection={selection} onDeleted={onDeleted} />
        </View>
      )}
      {selection.type === 'item' && <ItemInspector item={e as Item} project={project} />}
      {selection.type === 'wall' && <WallInspector wall={e as Wall} project={project} />}
      {selection.type === 'opening' && <OpeningInspector opening={e as Opening} project={project} />}
      {selection.type === 'room' && <RoomInspector room={e as Room} project={project} />}
      {selection.type === 'measurement' && <MeasurementInspector m={e as Measurement} project={project} />}
    </View>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
})
