/**
 * Diário de recuperação (web): cópia SÍNCRONA da edição em andamento no localStorage.
 *
 * O IndexedDB é assíncrono e o navegador pode encerrar a página antes de uma gravação
 * iniciada no `beforeunload` terminar (ou a aba pode ser encerrada sem evento algum).
 * Por isso, a cada alteração ainda não salva, o projeto em edição é copiado de forma
 * síncrona para o localStorage; ao reabrir, o app compara com o banco e recupera o que faltou.
 * O diário é por espaço (conta), então uma conta nunca recupera dados de outra.
 */
import type { Project } from '../domain/schema'

export interface JournalEntry {
  v: 1
  projectId: string
  /** Versão local em que a edição se baseava (para detectar alterações feitas por outra origem). */
  baseVersion: number | null
  project: Project
}

const PREFIX = 'casa:journal:'

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function writeJournal(space: string, project: Project, baseVersion: number | null): boolean {
  const s = storage()
  if (!s) return false
  try {
    const entry: JournalEntry = { v: 1, projectId: project.id, baseVersion, project }
    s.setItem(PREFIX + space, JSON.stringify(entry))
    return true
  } catch {
    // Cota do localStorage esgotada: a gravação normal no IndexedDB continua valendo.
    return false
  }
}

export function readJournal(space: string): JournalEntry | null {
  const s = storage()
  const raw = s?.getItem(PREFIX + space)
  if (!raw) return null
  try {
    const e = JSON.parse(raw) as JournalEntry
    return e && e.v === 1 && e.project && typeof e.projectId === 'string' ? e : null
  } catch {
    return null
  }
}

export function clearJournal(space: string, projectId?: string) {
  const s = storage()
  if (!s) return
  if (projectId) {
    const cur = readJournal(space)
    if (cur && cur.projectId !== projectId) return
  }
  s.removeItem(PREFIX + space)
}
