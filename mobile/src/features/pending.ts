import type { EntityRef } from '@shared/domain/operations'
import { isProvisional, type Project } from '@shared/domain/schema'
import { formatLength } from '@shared/domain/units'

const FIELD_LABEL: Record<string, string> = {
  width: 'largura',
  depth: 'profundidade',
  height: 'altura',
  thickness: 'espessura',
  elevation: 'elevação',
  offset: 'posição na parede',
}

export interface PendingEntry {
  name: string
  text: string
  ref: EntityRef | null
}

/** Medidas pendentes de confirmação (mesma regra do painel do projeto na web). */
export function pendingList(project: Project): PendingEntry[] {
  const floor = project.floors[0]
  const list: PendingEntry[] = []
  if (floor.ceilingHeightConfirmation !== 'confirmado')
    list.push({ name: 'Pé-direito', text: `${formatLength(floor.ceilingHeight, project.settings.unit)} (provisório)`, ref: null })
  const add = (
    type: EntityRef['type'],
    e: Project['walls'][number] | Project['openings'][number] | Project['items'][number] | Project['rooms'][number],
  ) => {
    if (!isProvisional(e)) return
    const text =
      e.verification.pendingFields.map((f) => FIELD_LABEL[f] ?? f).join(', ') ||
      (e.verification.position !== 'confirmado' ? 'posição' : 'medidas')
    list.push({ name: e.name, text, ref: { type, id: e.id } })
  }
  project.walls.forEach((w) => add('wall', w))
  project.openings.forEach((o) => add('opening', o))
  project.rooms.forEach((r) => add('room', r))
  project.items.forEach((i) => add('item', i))
  return list
}
