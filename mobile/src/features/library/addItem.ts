import type { CatalogEntry } from '@shared/domain/catalog'
import { makeItemFromCatalog } from '@shared/domain/factory'
import { polygonCentroid } from '@shared/domain/geometry'
import { addItem } from '@shared/domain/operations'
import type { Item, Point } from '@shared/domain/schema'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'

/**
 * Adiciona um objeto da biblioteca ao projeto. Nada é inserido automaticamente:
 * só acontece quando o usuário toca em “Adicionar”. Posição inicial: centro do ambiente
 * indicado (ou do primeiro ambiente), sempre editável depois.
 */
export function addCatalogItem(entry: CatalogEntry, overrides: Partial<Item> = {}, roomId?: string | null): Item | null {
  const p = useProjectStore.getState().project
  if (!p) return null
  const room = (roomId && p.rooms.find((r) => r.id === roomId)) || p.rooms[0]
  const at: Point = overrides.position ?? (room ? polygonCentroid(room.polygon) : { x: 0, y: 0 })
  const item = makeItemFromCatalog(
    entry.id,
    p.floors[0].id,
    { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 },
    overrides,
  )
  useProjectStore.getState().apply((proj) => addItem(proj, item))
  useUIStore.getState().setTool('select')
  useUIStore.getState().select({ type: 'item', id: item.id })
  useUIStore.getState().toast(`${item.name} adicionado. Arraste na planta para posicionar.`, 'sucesso')
  return item
}
