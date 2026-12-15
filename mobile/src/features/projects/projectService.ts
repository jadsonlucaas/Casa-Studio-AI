import { createResidenceProject } from '@shared/domain/seed'
import { emptyProject, nowIso, uid } from '@shared/domain/factory'
import { cloneProject } from '@shared/domain/operations'
import type { Project } from '@shared/domain/schema'
import { getImageStore, getRepository } from '@/services/persistence'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'

const LAST_KEY = 'lastProjectId'
const SEEDED_KEY = 'residenceSeeded'

/** Inicialização: reabre o último projeto ou cadastra a residência na primeira execução (igual à web). */
export async function bootstrap(): Promise<Project> {
  const repo = getRepository()
  await repo.init()
  const seeded = await repo.getMeta<boolean>(SEEDED_KEY, false)
  if (!seeded) {
    if ((await repo.count()) === 0) {
      const p = createResidenceProject()
      // Cópia inicial ainda não editada: não é enviada à nuvem até ser alterada.
      await repo.save(p, { pristine: true })
      await repo.setMeta(LAST_KEY, p.id)
    }
    await repo.setMeta(SEEDED_KEY, true)
  }
  const lastId = await repo.getMeta<string | null>(LAST_KEY, null)
  let p = lastId ? await repo.load(lastId).catch(() => null) : null
  if (!p) {
    const list = await repo.list()
    if (list.length) p = await repo.load(list[0].id)
  }
  if (!p) {
    p = createResidenceProject()
    await repo.save(p, { pristine: true })
  }
  await openProjectObject(p)
  return p
}

export async function openProjectObject(p: Project) {
  const st = useProjectStore.getState()
  if (st.project && st.saveState !== 'salvo') await st.saveNow()
  useProjectStore.getState().load(p, await getRepository().localVersion(p.id))
  useUIStore.getState().clearSelection()
  useUIStore.getState().setTool('select')
  useUIStore.getState().requestFit()
  await getRepository().setMeta(LAST_KEY, p.id)
}

export async function openProjectById(id: string) {
  const p = await getRepository().load(id)
  if (!p) throw new Error('Projeto não encontrado.')
  await openProjectObject(p)
}

export async function createNewProject(name: string, template: 'vazio' | 'residencia') {
  const p = template === 'residencia' ? createResidenceProject() : emptyProject(name.trim() || 'Novo projeto')
  if (template === 'residencia' && name.trim()) p.name = name.trim()
  await getRepository().save(p)
  await openProjectObject(p)
  return p
}

export async function renameProject(id: string, name: string) {
  const clean = name.trim()
  if (!clean) return
  const cur = useProjectStore.getState().project
  if (cur?.id === id) {
    useProjectStore.getState().apply((p) => ({ ...p, name: clean, updatedAt: nowIso() }))
    await useProjectStore.getState().saveNow()
    return
  }
  const p = await getRepository().load(id)
  if (p) await getRepository().save({ ...p, name: clean, updatedAt: nowIso() })
}

async function cloneWithImages(src: Project, name: string, layout?: { parentId: string; label: string }) {
  const copy = cloneProject(src, name, layout)
  const mapping = copy.referenceImages.map((img) => ({ from: img.id, to: uid('img') }))
  copy.referenceImages = copy.referenceImages.map((img, i) => ({ ...img, id: mapping[i].to }))
  for (const m of mapping) await getImageStore().copy(m.from, m.to, copy.id)
  await getRepository().save(copy)
  return copy
}

export async function duplicateProject(id: string) {
  await useProjectStore.getState().saveNow()
  const src = await getRepository().load(id)
  if (!src) throw new Error('Projeto não encontrado.')
  return cloneWithImages(src, `${src.name} (cópia)`)
}

/** Alternativa de layout: cópia independente vinculada ao original, que não é alterado. */
export async function createLayoutAlternative(id: string, label: string) {
  await useProjectStore.getState().saveNow()
  const src = await getRepository().load(id)
  if (!src) throw new Error('Projeto não encontrado.')
  const parentId = src.layout.parentProjectId ?? src.id
  const baseName = src.layout.parentProjectId ? src.name.replace(/ — .*$/, '') : src.name
  const copy = await cloneWithImages(src, `${baseName} — ${label.trim() || 'Alternativa'}`, {
    parentId,
    label: label.trim() || 'Alternativa',
  })
  await openProjectObject(copy)
  return copy
}

export async function removeProject(id: string) {
  await getRepository().remove(id)
  await getImageStore().removeProject(id)
  const cur = useProjectStore.getState().project
  if (cur?.id === id) {
    const list = await getRepository().list()
    if (list.length) await openProjectById(list[0].id)
    else {
      const p = createResidenceProject()
      await getRepository().save(p, { pristine: true })
      await openProjectObject(p)
    }
  }
}
