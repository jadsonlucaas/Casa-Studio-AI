import * as Haptics from 'expo-haptics'
import { normalizeAngle } from '@shared/domain/geometry'
import { duplicateEntities, findEntity, isEditable, removeEntities, updateItem, type EntityRef } from '@shared/domain/operations'
import type { Project } from '@shared/domain/schema'
import { usePrefsStore } from '@/stores/prefsStore'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'

function project(): Project | null {
  return useProjectStore.getState().project
}

export function haptic(kind: 'select' | 'success' | 'warning' = 'select') {
  if (!usePrefsStore.getState().haptics) return
  if (kind === 'select') void Haptics.selectionAsync().catch(() => undefined)
  else
    void Haptics.notificationAsync(
      kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
    ).catch(() => undefined)
}

/** Verifica bloqueio (individual ou da estrutura) e avisa o usuário. */
export function ensureEditable(ref: EntityRef): boolean {
  const p = project()
  if (!p) return false
  if (isEditable(p, ref)) return true
  const structural = p.settings.structureLocked && ref.type !== 'item' && ref.type !== 'measurement'
  useUIStore
    .getState()
    .toast(
      structural ? 'A estrutura está bloqueada. Desbloqueie em Projeto › Planta.' : 'Elemento bloqueado: desbloqueie para editar.',
      'info',
    )
  haptic('warning')
  return false
}

export function deleteEntity(ref: EntityRef) {
  if (!ensureEditable(ref)) return
  useProjectStore.getState().apply((p) => removeEntities(p, [ref]))
  useUIStore.getState().clearSelection()
  useUIStore.getState().toast('Elemento excluído. Toque em desfazer para recuperar.', 'info')
}

export function duplicateEntity(ref: EntityRef): EntityRef | null {
  const p = project()
  if (!p || ref.type === 'room' || ref.type === 'measurement') return null
  if (p.settings.structureLocked && ref.type !== 'item') {
    useUIStore.getState().toast('A estrutura está bloqueada.', 'info')
    return null
  }
  const { project: next, created } = duplicateEntities(p, [ref])
  useProjectStore.getState().apply(() => next)
  const c = created[0] ?? null
  useUIStore.getState().select(c)
  return c
}

export function rotateItem(id: string, delta: number) {
  if (!ensureEditable({ type: 'item', id })) return
  useProjectStore.getState().apply((p) => {
    const it = p.items.find((i) => i.id === id)
    return it ? updateItem(p, id, { rotation: normalizeAngle(it.rotation + delta) }) : p
  })
}

export function toggleLock(ref: EntityRef) {
  const p = project()
  if (!p) return
  const e = findEntity(p, ref)
  if (!e || !('locked' in e)) return
  const target = !e.locked
  useProjectStore.getState().apply((proj) => {
    const upd = <T extends { id: string; locked: boolean }>(arr: T[]) => arr.map((x) => (x.id === ref.id ? { ...x, locked: target } : x))
    return { ...proj, items: upd(proj.items), walls: upd(proj.walls), openings: upd(proj.openings), rooms: upd(proj.rooms) }
  })
  useUIStore.getState().toast(target ? 'Elemento bloqueado.' : 'Elemento desbloqueado.', 'info')
}

export function toggleVisible(ref: EntityRef) {
  const p = project()
  if (!p) return
  const e = findEntity(p, ref)
  if (!e || !('visible' in e)) return
  const target = !e.visible
  useProjectStore.getState().apply((proj) => {
    const upd = <T extends { id: string; visible: boolean }>(arr: T[]) => arr.map((x) => (x.id === ref.id ? { ...x, visible: target } : x))
    return { ...proj, items: upd(proj.items), walls: upd(proj.walls), openings: upd(proj.openings), rooms: upd(proj.rooms) }
  })
}
