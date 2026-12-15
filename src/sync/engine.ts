/**
 * Sincronização entre o banco local (IndexedDB) e a nuvem.
 *
 * Regras:
 * - O banco local continua sendo a fonte primária: o app funciona offline e só sincroniza
 *   quando há usuário conectado e rede.
 * - Cada projeto é sincronizado inteiro (documento JSON), com o horário do servidor como versão.
 * - Alteração só local → envia. Alteração só na nuvem → baixa. Alteração nos dois lados →
 *   a versão mais recente fica com o nome original e a outra é preservada como
 *   "(cópia de conflito)". Nenhuma versão é descartada.
 * - O conteúdo do projeto nunca é modificado pela sincronização (medidas, elementos e
 *   marcações de provisório chegam exatamente como foram salvos no outro aparelho).
 */
import type { Project } from '../domain/schema'
import { migrateAndValidate } from '../domain/migrations'
import { nowIso, uid } from '../domain/factory'
import { db, deleteProject, getImage, loadProject, putImage, saveProject, type SyncMetaRow } from '../persistence/db'

export interface RemoteRow {
  id: string
  updatedAt: string
  deleted: boolean
}

/** Operações na nuvem usadas pela sincronização (implementação real em ./remote.ts). */
export interface SyncRemote {
  list(): Promise<RemoteRow[]>
  get(id: string): Promise<{ data: unknown; updatedAt: string } | null>
  /** Grava o projeto e devolve o novo `updated_at` do servidor. */
  put(p: Project): Promise<string>
  markDeleted(id: string): Promise<string>
  uploadImage(id: string, blob: Blob): Promise<void>
  downloadImage(id: string): Promise<Blob | null>
}

export interface SyncResult {
  pushed: string[]
  pulled: string[]
  deletedLocal: string[]
  deletedRemote: string[]
  conflicts: string[]
}

const CONFLICT_SUFFIX = ' (cópia de conflito)'

/** Projeto local nunca editado e nunca sincronizado (ex.: cópia inicial criada ao abrir o app pela primeira vez). */
function isPristine(p: Project, meta: SyncMetaRow | undefined) {
  if (meta) return meta.base === null && meta.dirty === 0
  return p.updatedAt === p.createdAt
}

async function uploadMissingImages(remote: SyncRemote, p: Project) {
  for (const img of p.referenceImages) {
    if (await db.syncImages.get(img.id)) continue
    const blob = await getImage(img.id)
    if (!blob) continue
    await remote.uploadImage(img.id, blob)
    await db.syncImages.put({ id: img.id })
  }
}

async function downloadMissingImages(remote: SyncRemote, p: Project) {
  for (const img of p.referenceImages) {
    if (await getImage(img.id)) {
      await db.syncImages.put({ id: img.id })
      continue
    }
    const blob = await remote.downloadImage(img.id)
    if (blob) {
      await putImage(img.id, p.id, blob)
      await db.syncImages.put({ id: img.id })
    }
  }
}

async function push(remote: SyncRemote, p: Project, savedAt: string | undefined) {
  await uploadMissingImages(remote, p)
  const serverAt = await remote.put(p)
  // Só marca como sincronizado se o projeto não foi alterado de novo durante o envio.
  await db.transaction('rw', db.syncMeta, async () => {
    const cur = await db.syncMeta.get(p.id)
    const unchanged = !cur || cur.localSavedAt === savedAt
    await db.syncMeta.put({ id: p.id, base: serverAt, dirty: unchanged ? 0 : 1, localSavedAt: cur?.localSavedAt ?? nowIso(), deleted: 0 })
  })
}

async function pull(remote: SyncRemote, id: string): Promise<Project | null> {
  const row = await remote.get(id)
  if (!row || row.data == null) return null
  const p = migrateAndValidate(row.data)
  await downloadMissingImages(remote, p)
  await saveProject(p, { fromSync: true, base: row.updatedAt })
  return p
}

/** Guarda uma versão como novo projeto local (novo ID), para não perder nada num conflito. */
async function keepAsConflictCopy(p: Project) {
  const copy: Project = { ...p, id: uid('proj'), name: p.name.endsWith(CONFLICT_SUFFIX) ? p.name : p.name + CONFLICT_SUFFIX }
  // Fotografias com novos IDs (cada projeto tem as suas, como na duplicação).
  const images = []
  for (const img of p.referenceImages) {
    const id = uid('img')
    const blob = await getImage(img.id)
    if (blob) await putImage(id, copy.id, blob)
    images.push({ ...img, id })
  }
  copy.referenceImages = images
  await saveProject(copy)
  return copy
}

export async function syncOnce(remote: SyncRemote): Promise<SyncResult> {
  const result: SyncResult = { pushed: [], pulled: [], deletedLocal: [], deletedRemote: [], conflicts: [] }
  const remoteRows = new Map((await remote.list()).map((r) => [r.id, r]))
  const localRows = await db.projects.toArray()
  const metas = new Map((await db.syncMeta.toArray()).map((m) => [m.id, m]))
  const handled = new Set<string>()

  for (const row of localRows) {
    handled.add(row.id)
    const meta = metas.get(row.id)
    const r = remoteRows.get(row.id)
    const dirty = !meta || meta.dirty === 1
    const remoteChanged = !!r && r.updatedAt !== (meta?.base ?? null)

    if (!r) {
      if (isPristine(row.data, meta)) continue
      const local = await loadProject(row.id)
      if (local) {
        await push(remote, local, meta?.localSavedAt)
        result.pushed.push(row.id)
      }
      continue
    }

    if (r.deleted && remoteChanged) {
      if (dirty && meta?.base) {
        // Excluído em outro aparelho, mas alterado aqui depois da última sincronização: preserva como cópia.
        const local = await loadProject(row.id)
        if (local) await keepAsConflictCopy(local)
        result.conflicts.push(row.id)
      }
      await deleteProject(row.id, { fromSync: true })
      result.deletedLocal.push(row.id)
      continue
    }

    if (!dirty && !remoteChanged) continue
    if (dirty && !remoteChanged) {
      const local = await loadProject(row.id)
      if (local) {
        await push(remote, local, meta?.localSavedAt)
        result.pushed.push(row.id)
      }
      continue
    }
    if (!dirty && remoteChanged) {
      if (await pull(remote, row.id)) result.pulled.push(row.id)
      continue
    }
    // Conflito: alterado nos dois lados desde a última sincronização.
    const local = await loadProject(row.id)
    if (!local) continue
    const localNewer = Date.parse(meta?.localSavedAt ?? '') > Date.parse(r.updatedAt)
    result.conflicts.push(row.id)
    if (localNewer) {
      const remoteVersion = await remote.get(row.id)
      if (remoteVersion?.data != null) {
        const rp = migrateAndValidate(remoteVersion.data)
        await downloadMissingImages(remote, rp)
        await keepAsConflictCopy(rp)
      }
      await push(remote, local, meta?.localSavedAt)
      result.pushed.push(row.id)
    } else {
      await keepAsConflictCopy(local)
      if (await pull(remote, row.id)) result.pulled.push(row.id)
    }
  }

  // Exclusões feitas neste aparelho (o projeto já não existe localmente).
  for (const meta of metas.values()) {
    if (meta.deleted !== 1 || handled.has(meta.id)) continue
    handled.add(meta.id)
    const r = remoteRows.get(meta.id)
    if (r && !r.deleted && r.updatedAt !== meta.base) {
      // Alterado em outro aparelho depois da exclusão: a versão da nuvem volta a aparecer aqui.
      await db.syncMeta.delete(meta.id)
      if (await pull(remote, meta.id)) result.pulled.push(meta.id)
      continue
    }
    if (r && !r.deleted) {
      await remote.markDeleted(meta.id)
      result.deletedRemote.push(meta.id)
    }
    await db.syncMeta.delete(meta.id)
  }

  // Projetos que só existem na nuvem.
  for (const r of remoteRows.values()) {
    if (handled.has(r.id) || r.deleted) continue
    if (await pull(remote, r.id)) result.pulled.push(r.id)
  }

  return result
}

/**
 * Ao trocar de conta (ou conectar pela primeira vez), esquece o estado de sincronização anterior:
 * todos os projetos locais passam a ser enviados para a conta atual.
 */
export async function resetSyncState() {
  await db.transaction('rw', db.syncMeta, db.syncImages, async () => {
    const metas = await db.syncMeta.toArray()
    for (const m of metas) {
      if (m.deleted) await db.syncMeta.delete(m.id)
      else if (m.base !== null) await db.syncMeta.put({ ...m, base: null, dirty: 1 })
    }
    await db.syncImages.clear()
  })
}
