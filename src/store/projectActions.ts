import { createResidenceProject } from '../domain/seed'
import { emptyProject, nowIso, uid } from '../domain/factory'
import { cloneProject } from '../domain/operations'
import type { Project } from '../domain/schema'
import { copyImages, db, deleteProject, getPref, listProjects, loadProject, saveProject, setPref } from '../persistence/db'
import { buildExport, exportFileName, importProjectFromText } from '../persistence/io'
import { ProjectValidationError } from '../domain/migrations'
import { useProjectStore } from './projectStore'
import { useUIStore } from './uiStore'

const LAST_KEY = 'lastProjectId'

/** Inicialização: reabre o último projeto ou cadastra a residência na primeira execução. */
export async function bootstrap(): Promise<Project> {
  const seeded = await getPref<boolean>('residenceSeeded', false)
  if (!seeded) {
    const count = await db.projects.count()
    if (count === 0) {
      const p = createResidenceProject()
      // Cópia inicial ainda não editada: não é enviada à nuvem até ser alterada.
      await saveProject(p, { fromSync: true })
      await setPref(LAST_KEY, p.id)
    }
    await setPref('residenceSeeded', true)
  }
  const lastId = await getPref<string | null>(LAST_KEY, null)
  let p = lastId ? await loadProject(lastId).catch(() => null) : null
  if (!p) {
    const list = await listProjects()
    if (list.length) p = await loadProject(list[0].id)
  }
  if (!p) {
    p = createResidenceProject()
    await saveProject(p)
  }
  await openProjectObject(p)
  return p
}

export async function openProjectObject(p: Project) {
  const st = useProjectStore.getState()
  if (st.project && st.saveState !== 'salvo') await st.saveNow()
  useProjectStore.getState().load(p)
  useUIStore.getState().clearSelection()
  await setPref(LAST_KEY, p.id)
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
      await saveProject(p)
      await openProjectObject(p)
    }
  }
}

export function downloadText(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime })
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
