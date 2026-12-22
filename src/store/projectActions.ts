import { createResidenceProject } from '../domain/seed'
import { emptyProject, nowIso, uid } from '../domain/factory'
import { cloneProject } from '../domain/operations'
import { alignHouse } from '../domain/align'
import type { Project } from '../domain/schema'
import { activeSpace, CasaDB, copyImages, db, deleteProject, getLocalVersion, getPref, LEGACY_DB_NAME, listProjects, loadProject, openSpace, saveProject, setPref, spaceDbName, type SpaceId } from '../persistence/db'
import { clearJournal, readJournal } from '../persistence/journal'
import { buildExport, exportFileName, importProjectFromText } from '../persistence/io'
import { ProjectValidationError } from '../domain/migrations'
import { useProjectStore } from './projectStore'
import { useUIStore } from './uiStore'

const LAST_KEY = 'lastProjectId'

/** Inicialização do espaço ativo: reabre o último projeto ou cadastra a residência na primeira execução. */
export async function bootstrap(): Promise<Project> {
  const seeded = await getPref<boolean>('residenceSeeded', false)
  if (!seeded) {
    const count = await db.projects.count()
    if (count === 0) {
      const p = createResidenceProject()
      // Cópia inicial ainda não editada: não é enviada à nuvem até ser alterada.
      await saveProject(p, { pristine: true })
      await setPref(LAST_KEY, p.id)
    }
    await setPref('residenceSeeded', true)
  }
  const recovered = await recoverJournal()
  const lastId = recovered ?? (await getPref<string | null>(LAST_KEY, null))
  let p = lastId ? await loadProject(lastId).catch(() => null) : null
  if (!p) {
    const list = await listProjects()
    if (list.length) p = await loadProject(list[0].id)
  }
  if (!p) {
    p = createResidenceProject()
    await saveProject(p, { pristine: true })
  }
  await openProjectObject(p)
  return p
}

/** Avisos de recuperação para a interface (definido pelo App). */
let notify: ((msg: string, tone?: 'info' | 'sucesso' | 'erro') => void) | null = null
export function setActionNotifier(fn: typeof notify) {
  notify = fn
}

/**
 * Recupera edições que ficaram só no diário síncrono (página fechada antes de gravar no IndexedDB).
 * Se o projeto foi alterado por outra origem depois, a edição recuperada vira cópia (nada é perdido).
 */
export async function recoverJournal(): Promise<string | null> {
  const space = activeSpace()
  const j = readJournal(space)
  if (!j) return null
  try {
    const { migrateAndValidate } = await import('../domain/migrations')
    const project = migrateAndValidate(j.project)
    const stored = await loadProject(project.id).catch(() => null)
    if (stored && JSON.stringify(stored) === JSON.stringify(project)) {
      clearJournal(space)
      return null
    }
    const res = await saveProject(project, { expectVersion: stored ? j.baseVersion : null })
    clearJournal(space)
    const id = res.conflictCopy?.id ?? project.id
    notify?.(res.conflictCopy ? 'Alterações não salvas foram recuperadas como cópia (o projeto foi alterado depois).' : 'Alterações não salvas da última sessão foram recuperadas.', 'info')
    return id
  } catch {
    // Diário inválido: mantido para análise manual, sem bloquear a abertura do app.
    return null
  }
}

export async function openProjectObject(p: Project) {
  const st = useProjectStore.getState()
  if (st.project && st.saveState !== 'salvo') await st.saveNow()
  useProjectStore.getState().load(p, await getLocalVersion(p.id))
  useUIStore.getState().clearSelection()
  await setPref(LAST_KEY, p.id)
}

/**
 * Troca o espaço de armazenamento (conta ↔ sem conta). Salva o projeto aberto no espaço atual,
 * abre o banco do novo espaço e carrega seus projetos. Nada de um espaço passa para o outro.
 */
export async function switchToSpace(space: SpaceId): Promise<void> {
  if (space === activeSpace()) return
  const st = useProjectStore.getState()
  if (st.project && st.saveState !== 'salvo') await st.saveNow()
  useProjectStore.getState().unload()
  useUIStore.getState().clearSelection()
  openSpace(space)
  await bootstrap()
}

/**
 * Migração da Fase 1.1 (uma vez por aparelho): projetos que já tinham sido sincronizados com uma conta
 * no banco único antigo passam para o banco dessa conta. Projetos nunca sincronizados ficam no espaço
 * sem conta. Cópia verificada antes de remover do banco antigo; nenhum dado é descartado.
 */
export async function migrateLegacyAccountData(): Promise<number> {
  const legacy = new CasaDB(LEGACY_DB_NAME)
  try {
    if (await legacy.prefs.get('fase11:migrated')) return 0
    const owner = (await legacy.prefs.get('sync:userId'))?.value as string | undefined
    let moved = 0
    if (owner) {
      const target = new CasaDB(spaceDbName(`user:${owner}`))
      try {
        const metas = (await legacy.syncMeta.toArray()).filter((m) => m.legacyBase || m.revision !== null)
        for (const m of metas) {
          const row = await legacy.projects.get(m.id)
          const images = await legacy.images.where('projectId').equals(m.id).toArray()
          await target.transaction('rw', target.projects, target.images, target.syncMeta, async () => {
            if (row && !(await target.projects.get(m.id))) await target.projects.put(row)
            for (const img of images) if (!(await target.images.get(img.id))) await target.images.put(img)
            if (!(await target.syncMeta.get(m.id))) await target.syncMeta.put(m)
          })
          // Verificação antes de remover do banco antigo.
          const copied = await target.projects.get(m.id)
          const copiedImages = await target.images.where('projectId').equals(m.id).count()
          const ok = (!row || JSON.stringify(copied?.data) === JSON.stringify(row.data)) && copiedImages >= images.length
          if (!ok) continue
          await legacy.transaction('rw', legacy.projects, legacy.images, legacy.syncMeta, async () => {
            await legacy.projects.delete(m.id)
            await legacy.images.where('projectId').equals(m.id).delete()
            await legacy.syncMeta.delete(m.id)
          })
          if (row) moved++
        }
        const lastId = (await legacy.prefs.get(LAST_KEY))?.value
        if (lastId && (await target.projects.get(lastId as string))) await target.prefs.put({ key: LAST_KEY, value: lastId })
        await target.prefs.put({ key: 'residenceSeeded', value: true })
      } finally {
        target.close()
      }
    }
    // Estado de sincronização do banco único antigo não vale mais para o espaço sem conta.
    await legacy.syncImages.clear()
    await legacy.prefs.put({ key: 'fase11:migrated', value: { at: new Date().toISOString(), owner: owner ?? null, moved } })
    return moved
  } finally {
    legacy.close()
  }
}

/** Projetos do espaço sem conta (para a importação explícita para uma conta). */
export async function listLocalOnlyProjects() {
  const local = new CasaDB(spaceDbName('local'))
  try {
    return await listProjects(local)
  } finally {
    local.close()
  }
}

/**
 * Importa, mediante confirmação do usuário, projetos do espaço sem conta para a conta ativa.
 * Cria CÓPIAS com novos IDs (o original continua no espaço sem conta) que serão enviadas à nuvem.
 */
export async function importLocalProjectsToAccount(ids: string[]): Promise<Project[]> {
  if (activeSpace() === 'local') throw new Error('Entre em uma conta para importar.')
  const local = new CasaDB(spaceDbName('local'))
  const out: Project[] = []
  try {
    for (const id of ids) {
      const row = await local.projects.get(id)
      if (!row) continue
      const { migrateAndValidate } = await import('../domain/migrations')
      const src = migrateAndValidate(row.data)
      const copy = cloneProject(src, src.name)
      const mapping = copy.referenceImages.map((img) => ({ from: img.id, to: uid('img') }))
      copy.referenceImages = copy.referenceImages.map((img, i) => ({ ...img, id: mapping[i].to }))
      for (const m of mapping) {
        const blob = (await local.images.get(m.from))?.blob
        if (blob) await db.images.put({ id: m.to, projectId: copy.id, blob })
      }
      await saveProject(copy)
      out.push(copy)
    }
  } finally {
    local.close()
  }
  return out
}

export async function openProjectById(id: string) {
  const p = await loadProject(id)
  if (!p) throw new Error('Projeto não encontrado.')
  await openProjectObject(p)
}

export async function createNewProject(name: string, template: 'vazio' | 'residencia') {
  const p = template === 'residencia' ? createResidenceProject() : emptyProject(name)
  if (template === 'vazio') p.name = name
  else if (name.trim()) p.name = name.trim()
  await saveProject(p)
  await openProjectObject(p)
  return p
}

export async function renameProject(id: string, name: string) {
  const cur = useProjectStore.getState().project
  if (cur?.id === id) {
    useProjectStore.getState().apply((p) => ({ ...p, name, updatedAt: nowIso() }))
    await useProjectStore.getState().saveNow()
    return
  }
  const p = await loadProject(id)
  if (p) await saveProject({ ...p, name, updatedAt: nowIso() })
}

async function cloneWithImages(src: Project, name: string, layout?: { parentId: string; label: string }) {
  const copy = cloneProject(src, name, layout)
  const mapping = copy.referenceImages.map((img) => ({ from: img.id, to: uid('img') }))
  copy.referenceImages = copy.referenceImages.map((img, i) => ({ ...img, id: mapping[i].to }))
  await copyImages(mapping, copy.id)
  await saveProject(copy)
  return copy
}

export async function duplicateProject(id: string) {
  await useProjectStore.getState().saveNow()
  const src = await loadProject(id)
  if (!src) throw new Error('Projeto não encontrado.')
  return cloneWithImages(src, `${src.name} (cópia)`)
}

/** Alternativa de layout: cópia independente vinculada ao projeto original. O original não é alterado. */
export async function createLayoutAlternative(id: string, label: string) {
  await useProjectStore.getState().saveNow()
  const src = await loadProject(id)
  if (!src) throw new Error('Projeto não encontrado.')
  const parentId = src.layout.parentProjectId ?? src.id
  const baseName = src.layout.parentProjectId ? src.name.replace(/ — .*$/, '') : src.name
  const copy = await cloneWithImages(src, `${baseName} — ${label}`, { parentId, label })
  await openProjectObject(copy)
  return copy
}

export async function removeProject(id: string) {
  await deleteProject(id)
  const cur = useProjectStore.getState().project
  if (cur?.id === id) {
    const list = await listProjects()
    if (list.length) await openProjectById(list[0].id)
    else {
      const p = createResidenceProject()
      await saveProject(p, { pristine: true })
      await openProjectObject(p)
    }
  }
}

export function downloadText(filename: string, text: string, mime = 'application/json') {
  downloadBlob(filename, new Blob([text], { type: mime }))
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportCurrentProject() {
  const p = useProjectStore.getState().project
  if (!p) return
  await useProjectStore.getState().saveNow()
  const file = await buildExport(p)
  downloadText(exportFileName(p), JSON.stringify(file, null, 2))
  useUIStore.getState().toast(`Projeto exportado (${p.referenceImages.length} fotografia(s) incluída(s)).`, 'sucesso')
}

export async function importProjectFile(file: File) {
  const ui = useUIStore.getState()
  try {
    const { IMPORT_LIMITS } = await import('../domain/exchange')
    if (file.size > IMPORT_LIMITS.maxFileBytes) throw new ProjectValidationError('O arquivo é grande demais para importar (limite de 200 MB).')
    const text = await file.text()
    const p = await importProjectFromText(text)
    await openProjectObject(p)
    ui.toast(`Projeto "${p.name}" importado com sucesso.`, 'sucesso')
    return p
  } catch (e) {
    const msg = e instanceof ProjectValidationError ? [e.message, ...e.details].join(' ') : `Falha ao importar: ${e instanceof Error ? e.message : String(e)}`
    ui.toast(msg, 'erro')
    return null
  }
}

/**
 * "Alinhar casa": endireita e encaixa as paredes desenhadas à mão (ver domain/align.ts).
 * Uma única etapa no histórico: Desfazer (Ctrl+Z) volta tudo.
 */
export function alignHouseNow() {
  const ui = useUIStore.getState()
  const st = useProjectStore.getState()
  const p = st.project
  if (!p) return
  if (p.settings.structureLocked) return ui.toast('A estrutura está bloqueada. Desbloqueie para alinhar a casa.', 'info')
  const r = alignHouse(p)
  const nw = r.changedWallIds.length
  const no = r.changedOpeningIds.length
  const ni = r.changedItemIds.length
  if (!nw && !no && !ni) return ui.toast('A casa já está alinhada: nada precisou de ajuste.', 'info')
  st.apply(() => r.project)
  ui.select([
    ...r.changedWallIds.map((id) => ({ type: 'wall' as const, id })),
    ...r.changedOpeningIds.map((id) => ({ type: 'opening' as const, id })),
    ...r.changedItemIds.map((id) => ({ type: 'item' as const, id })),
  ])
  const parts: string[] = []
  if (nw) parts.push(`${nw} parede${nw > 1 ? 's' : ''} alinhada${nw > 1 ? 's' : ''} (maior ajuste: ${Math.max(1, Math.round(r.maxShift * 100))} cm)`)
  if (no) parts.push(`${no} porta${no > 1 ? 's' : ''}/janela${no > 1 ? 's' : ''} encostada${no > 1 ? 's' : ''} no canto`)
  if (ni) parts.push(`${ni} móve${ni > 1 ? 'is' : 'l'} endireitado${ni > 1 ? 's' : ''}`)
  const msg = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}` : parts[0]
  ui.toast(`${msg[0].toUpperCase()}${msg.slice(1)}. As medidas confirmadas da casa não foram alteradas. Para voltar, use Desfazer (Ctrl+Z).`, 'sucesso')
}
