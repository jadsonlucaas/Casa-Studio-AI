import { create } from 'zustand'
import { useProjectStore } from './projectStore'
import { useUIStore } from './uiStore'
import { duplicateEntities, findEntity, isEditable, removeEntities, updateItem, type EntityRef } from '../domain/operations'
import type { Item, Project } from '../domain/schema'
import { normalizeAngle } from '../domain/geometry'

export const useProject = () => useProjectStore((s) => s.project)

export function getProject(): Project {
  const p = useProjectStore.getState().project
  if (!p) throw new Error('Nenhum projeto aberto')
  return p
}

/** Verifica bloqueio e avisa o usuário. */
export function ensureEditable(refs: EntityRef[]): EntityRef[] {
  const p = getProject()
  const ok = refs.filter((r) => isEditable(p, r))
  if (ok.length < refs.length) {
    const structural = p.settings.structureLocked && refs.some((r) => r.type !== 'item' && r.type !== 'measurement')
    useUIStore.getState().toast(structural ? 'A estrutura está bloqueada. Desbloqueie em Configurações ou na barra inferior.' : 'Elemento bloqueado: desbloqueie para editar.', 'info')
  }
  return ok
}

export function deleteSelection() {
  const sel = useUIStore.getState().selection
  if (!sel.length) return
  const ok = ensureEditable(sel)
  if (!ok.length) return
  useProjectStore.getState().apply((p) => removeEntities(p, ok))
  useUIStore.getState().clearSelection()
  useUIStore.getState().toast(`${ok.length} elemento(s) excluído(s). Use Ctrl+Z para desfazer.`, 'info')
}

export function duplicateSelection() {
  const sel = useUIStore.getState().selection.filter((s) => s.type !== 'room' && s.type !== 'measurement')
  if (!sel.length) return
  const p = getProject()
  if (p.settings.structureLocked && sel.some((s) => s.type !== 'item')) {
    useUIStore.getState().toast('A estrutura está bloqueada.', 'info')
    return
  }
  const { project, created } = duplicateEntities(p, sel)
  useProjectStore.getState().apply(() => project)
  useUIStore.getState().select(created)
}

export function rotateSelection(delta: number) {
  const sel = ensureEditable(useUIStore.getState().selection.filter((s) => s.type === 'item'))
  if (!sel.length) return
  useProjectStore.getState().apply((p) => {
    let n = p
    for (const s of sel) {
      const it = n.items.find((i) => i.id === s.id)
      if (it) n = updateItem(n, it.id, { rotation: normalizeAngle(it.rotation + delta) })
    }
    return n
  })
}

export function nudgeSelection(dx: number, dy: number) {
  const sel = ensureEditable(useUIStore.getState().selection.filter((s) => s.type === 'item'))
  if (!sel.length) return
  useProjectStore.getState().apply((p) => {
    let n = p
    for (const s of sel) {
      const it = n.items.find((i) => i.id === s.id)
      if (it) n = updateItem(n, it.id, { position: { x: it.position.x + dx, y: it.position.y + dy } })
    }
    return n
  })
}

export function toggleLockSelection() {
  const sel = useUIStore.getState().selection
  if (!sel.length) return
  const p = getProject()
  const ents = sel.map((r) => findEntity(p, r)).filter((e): e is Item => !!e && 'locked' in e)
  const target = !ents.every((e) => e.locked)
  useProjectStore.getState().apply((proj) => {
    const ids = new Set(sel.map((s) => s.id))
    const upd = <T extends { id: string; locked: boolean }>(arr: T[]) => arr.map((e) => (ids.has(e.id) ? { ...e, locked: target } : e))
    return { ...proj, items: upd(proj.items), walls: upd(proj.walls), openings: upd(proj.openings), rooms: upd(proj.rooms) }
  })
  useUIStore.getState().toast(target ? 'Elemento(s) bloqueado(s).' : 'Elemento(s) desbloqueado(s).', 'info')
}

/* ------- Diálogo de confirmação (evita window.confirm) ------- */
interface ConfirmState {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  danger: boolean
  resolve: ((b: boolean) => void) | null
}
export const useConfirmStore = create<ConfirmState>(() => ({ open: false, title: '', message: '', confirmLabel: 'Confirmar', danger: false, resolve: null }))

export function confirmAction(opts: { title: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirmStore.setState({ open: true, title: opts.title, message: opts.message, confirmLabel: opts.confirmLabel ?? 'Confirmar', danger: !!opts.danger, resolve })
  })
}
