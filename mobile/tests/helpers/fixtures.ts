import { createResidenceProject } from '@shared/domain/seed'
import type { Project } from '@shared/domain/schema'
import { useProjectStore } from '@/stores/projectStore'

/** Carrega a residência cadastrada (dados reais do usuário, com provisórios marcados) no store. */
export function loadResidence(): Project {
  const p = createResidenceProject()
  useProjectStore.getState().load(p)
  return p
}

export const byName = (p: Project, name: string) => p.items.find((i) => i.name.toLowerCase().includes(name.toLowerCase()))
export const roomByName = (p: Project, name: string) => p.rooms.find((r) => r.name.toLowerCase().includes(name.toLowerCase()))
