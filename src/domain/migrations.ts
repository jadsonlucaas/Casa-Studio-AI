import { ProjectSchema, SCHEMA_VERSION, type Project } from './schema'

/**
 * Migrações do esquema. Cada função recebe um objeto na versão N e devolve na versão N+1.
 * Ao alterar o modelo, incremente SCHEMA_VERSION e adicione a migração aqui.
 */
const MIGRATIONS: Record<number, (input: Record<string, unknown>) => Record<string, unknown>> = {
  // Exemplo para o futuro:
  // 1: (p) => ({ ...p, schemaVersion: 2, novoCampo: [] }),
}

export class ProjectValidationError extends Error {
  details: string[]
  constructor(message: string, details: string[] = []) {
    super(message)
    this.details = details
  }
}

/** Migra (se necessário) e valida um projeto vindo do armazenamento ou de importação. */
export function migrateAndValidate(raw: unknown): Project {
  if (!raw || typeof raw !== 'object') throw new ProjectValidationError('Arquivo de projeto vazio ou inválido.')
  let obj = raw as Record<string, unknown>
  let version = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 0
  if (version > SCHEMA_VERSION) {
    throw new ProjectValidationError(`Este projeto foi criado por uma versão mais nova do aplicativo (esquema ${version}).`)
  }
  while (version < SCHEMA_VERSION) {
    const m = MIGRATIONS[version]
    if (!m) throw new ProjectValidationError(`Não há migração disponível para o esquema ${version}.`)
    obj = m(obj)
    version++
  }
  const parsed = ProjectSchema.safeParse(obj)
  if (!parsed.success) {
    const details = parsed.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`)
    throw new ProjectValidationError('O arquivo não corresponde ao formato de projeto do Casa Studio AI.', details)
  }
  validateReferences(parsed.data)
  return parsed.data
}

/** Verifica integridade referencial (aberturas → paredes, itens → pavimentos). */
export function validateReferences(p: Project) {
  const errors: string[] = []
  const wallIds = new Set(p.walls.map((w) => w.id))
  const floorIds = new Set(p.floors.map((f) => f.id))
  const roomIds = new Set(p.rooms.map((r) => r.id))
  const ids = new Set<string>()
  for (const e of [...p.walls, ...p.openings, ...p.rooms, ...p.items, ...p.measurements, ...p.referenceImages]) {
    if (ids.has(e.id)) errors.push(`Identificador duplicado: ${e.id}`)
    ids.add(e.id)
  }
  for (const o of p.openings) if (!wallIds.has(o.wallId)) errors.push(`Abertura "${o.name}" aponta para parede inexistente.`)
  for (const i of p.items) if (!floorIds.has(i.floorId)) errors.push(`Item "${i.name}" aponta para pavimento inexistente.`)
  for (const w of p.walls) if (!floorIds.has(w.floorId)) errors.push(`Parede "${w.name}" aponta para pavimento inexistente.`)
  for (const img of p.referenceImages) if (img.roomId && !roomIds.has(img.roomId)) errors.push(`Fotografia "${img.name}" aponta para ambiente inexistente.`)
  if (errors.length) throw new ProjectValidationError('O projeto possui referências inválidas.', errors.slice(0, 10))
}
