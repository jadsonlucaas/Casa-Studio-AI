/**
 * Motor de sincronização COMPARTILHADO (web e aplicativo nativo).
 *
 * Não depende de IndexedDB, SQLite nem Supabase: cada plataforma fornece um `LocalSyncStore`
 * (banco do aparelho) e um `SyncRemote` (nuvem). As regras abaixo valem para todas.
 *
 * Protocolo (controle de concorrência otimista):
 * - Cada projeto na nuvem tem uma `revision` controlada pelo SERVIDOR.
 * - O aparelho guarda a revisão em que sua cópia se baseia e envia alterações com essa revisão.
 *   O servidor só aceita se a revisão ainda for a mesma (comparação atômica com bloqueio de linha);
 *   caso contrário responde "conflict" — nunca há sobrescrita silenciosa.
 * - Cada envio leva um `opId`. Reenviar a mesma operação (resposta perdida) não duplica nada.
 * - Conflito (alterado aqui e lá): a versão da nuvem é preservada como "(cópia de conflito)"
 *   (projeto novo, também enviado à nuvem) e a versão deste aparelho segue com o ID original.
 *   A decisão NÃO usa o relógio do aparelho.
 * - Exclusão é uma "lápide" com revisão. Um aparelho com alterações num projeto excluído em outro
 *   aparelho preserva essas alterações como cópia (novo ID); o projeto excluído não é recriado.
 * - Alterações locais feitas DURANTE a sincronização são detectadas pelo contador `localVersion`
 *   e nunca são sobrescritas por dados vindos da nuvem.
 * - O conteúdo do projeto (medidas, elementos, marcações de provisório) nunca é modificado aqui.
 */
import type { Project } from '../domain/schema'
import { migrateAndValidate } from '../domain/migrations'
import { assertSaneProject } from '../domain/exchange'

/* ------------------------------------------------------------------ tipos */

export interface SyncMeta {
  id: string
  /** Revisão do servidor em que a cópia local se baseia (null = nunca sincronizado). */
  revision: number | null
  /** Versões anteriores (antes da Fase 1.1) guardavam o `updated_at` do servidor. */
  legacyBase?: string | null
  /** 1 quando há alteração local ainda não confirmada pela nuvem. */
  dirty: 0 | 1
  /** Contador local, incrementado a cada gravação feita neste aparelho. */
  localVersion: number
  /** 1 quando o projeto foi excluído neste aparelho (exclusão a propagar). */
  deleted: 0 | 1
  /** Operação enviada e ainda não confirmada (para reenvio idempotente). */
  pendingOp: { opId: string; localVersion: number } | null
  /** Fotografias do projeto excluído (para remover da nuvem após a exclusão). */
  imageIds?: string[]
}

export interface RemoteRow {
  id: string
  revision: number
  deleted: boolean
  updatedAt: string
  lastOpId: string | null
}

export type WriteStatus = 'ok' | 'conflict' | 'deleted' | 'missing'
export interface WriteResult {
  status: WriteStatus
  revision: number | null
  lastOpId: string | null
}

/**
 * Conteúdo binário de uma fotografia. Na web é um `Blob`; no app nativo, base64 (ver ./sqlStore.ts).
 */
export interface ImagePayload {
  readonly size: number
  readonly type?: string
}

/** Nuvem (implementação real em ./supabaseRemote.ts; nos testes, Postgres real ou memória). */
export interface SyncRemote<I extends ImagePayload = Blob> {
  list(): Promise<RemoteRow[]>
  get(id: string): Promise<{ data: unknown; revision: number; deleted: boolean } | null>
  push(p: Project, baseRevision: number | null, opId: string): Promise<WriteResult>
  remove(id: string, baseRevision: number | null, opId: string): Promise<WriteResult>
  uploadImage(id: string, blob: I, mime: string): Promise<void>
  /** null = não existe na nuvem. Falhas de rede devem lançar erro. */
  downloadImage(id: string): Promise<I | null>
  deleteImages?(ids: string[]): Promise<void>
}

/** Banco local do aparelho, visto pela sincronização. Todas as operações "atômicas" são transações. */
export interface LocalSyncStore<I extends ImagePayload = Blob> {
  listProjectIds(): Promise<string[]>
  loadProject(id: string): Promise<Project | null>
  listMetas(): Promise<SyncMeta[]>
  getMeta(id: string): Promise<SyncMeta | undefined>
  /** Grava a versão da nuvem como limpa SE a versão local ainda for `expectedLocalVersion` (null = não existe localmente). */
  applyRemote(p: Project, revision: number, expectedLocalVersion: number | null): Promise<boolean>
  /** Envio confirmado: grava a revisão; fica limpo apenas se não houve nova alteração local. */
  ackPush(id: string, revision: number, pushedLocalVersion: number): Promise<void>
  setPendingOp(id: string, op: { opId: string; localVersion: number } | null): Promise<void>
  /** Ajusta a revisão-base sem marcar como limpo (null = tratar como nunca enviado). */
  setRevision(id: string, revision: number | null): Promise<void>
  /** Exclusão vinda da nuvem; só exclui se a versão local ainda for `expectedLocalVersion`. */
  removeLocal(id: string, expectedLocalVersion: number | null): Promise<boolean>
  /** Remove a lápide local (exclusão já propagada ou descartada). */
  forgetDeleted(id: string): Promise<void>
  /** Grava um projeto NOVO (cópia de conflito). Retorna false se já existir (não sobrescreve). */
  saveNewProject(p: Project): Promise<boolean>
  getImage(id: string): Promise<I | null>
  putImage(id: string, projectId: string, blob: I): Promise<void>
  isImageSynced(id: string): Promise<boolean>
  markImageSynced(id: string): Promise<void>
  setImagePending(id: string, projectId: string, pending: boolean): Promise<void>
  listPendingImages(): Promise<{ id: string; projectId: string }[]>
}

export interface SyncConflict {
  id: string
  copyId: string | null
  reason: 'editado_nos_dois' | 'excluido_em_outro' | 'excluido_aqui_editado_em_outro'
}

export interface SyncResult {
  pushed: string[]
  pulled: string[]
  deletedLocal: string[]
  deletedRemote: string[]
  conflicts: SyncConflict[]
  errors: { id: string; message: string }[]
  /** Fotografias que ainda não puderam ser baixadas (pendentes). */
  pendingImages: number
}

/**
 * A fotografia guardada neste aparelho está vazia ou não pôde ser lida (acontece no Safari do iPhone com
 * arquivos guardados no IndexedDB). Não é falha da nuvem: o projeto segue sendo enviado sem ela.
 */
export class UnreadableImageError extends Error {
  constructor(message = 'Fotografia vazia ou ilegível neste aparelho.') {
    super(message)
    this.name = 'UnreadableImageError'
  }
}

export class SyncCancelledError extends Error {
  constructor() {
    super('Sincronização cancelada.')
  }
}

export interface SyncOptions {
  signal?: { aborted: boolean }
  /** Gerador de IDs de operação (UUID). */
  newOpId: () => string
}

export const CONFLICT_SUFFIX = ' (cópia de conflito)'

/* --------------------------------------------------------------- auxiliares */

export function isPristineMeta(meta: SyncMeta | undefined): boolean {
  return !!meta && meta.revision === null && !meta.legacyBase && meta.dirty === 0 && meta.deleted === 0
}

/** Cópia de um projeto com ID novo e DETERMINÍSTICO (repetir a sincronização não cria duplicatas). */
export function conflictCopy(p: Project, copyId: string): { project: Project; imageMap: Map<string, string> } {
  const imageMap = new Map<string, string>()
  const images = p.referenceImages.map((img) => {
    const nid = `${img.id}~${copyId.slice(-12)}`
    imageMap.set(img.id, nid)
    return { ...img, id: nid }
  })
  const name = p.name.endsWith(CONFLICT_SUFFIX) ? p.name : p.name + CONFLICT_SUFFIX
  // Alternativas de layout que apontavam para este projeto continuam apontando para o original.
  return { project: { ...structuredClone(p), id: copyId, name, referenceImages: images }, imageMap }
}

function isNetworkError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e)
  return /failed to fetch|network|load failed|fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timeout/i.test(msg)
}

/* ------------------------------------------------------------------ motor */

export async function syncOnce<I extends ImagePayload = Blob>(remote: SyncRemote<I>, local: LocalSyncStore<I>, opts: SyncOptions): Promise<SyncResult> {
  const result: SyncResult = { pushed: [], pulled: [], deletedLocal: [], deletedRemote: [], conflicts: [], errors: [], pendingImages: 0 }
  const check = () => {
    if (opts.signal?.aborted) throw new SyncCancelledError()
  }

  check()
  const remoteRows = new Map((await remote.list()).map((r) => [r.id, r]))
  check()
  const localIds = await local.listProjectIds()
  const metas = new Map((await local.listMetas()).map((m) => [m.id, m]))
  const handled = new Set<string>()

  /* ---- fotografias ---- */

  async function uploadImages(p: Project) {
    let pendingIds: Set<string> | null = null
    for (const img of p.referenceImages) {
      check()
      if (await local.isImageSynced(img.id)) continue
      const blob = await local.getImage(img.id)
      if (!blob) continue // ainda pendente de download neste aparelho: já está na nuvem.
      try {
        if (blob.size === 0) throw new UnreadableImageError()
        await remote.uploadImage(img.id, blob, img.mime || blob.type || 'image/jpeg')
        await local.markImageSynced(img.id)
      } catch (e) {
        if (!(e instanceof UnreadableImageError)) throw e
        // Cópia local estragada: não trava o projeto. Fica pendente (recupera da nuvem se lá existir)
        // e o aviso aparece uma única vez, não a cada sincronização.
        pendingIds ??= new Set((await local.listPendingImages()).map((x) => x.id))
        if (!pendingIds.has(img.id)) {
          await local.setImagePending(img.id, p.id, true)
          pendingIds.add(img.id)
          result.errors.push({ id: p.id, message: `Fotografia "${img.name}" está vazia ou ilegível neste aparelho e não foi enviada. O projeto foi sincronizado sem ela; se faltar, adicione a foto de novo.` })
        }
      }
    }
  }

  /** Baixa as fotografias de `p`. `sourceIds` mapeia ID local → ID na nuvem (cópias de conflito). */
  async function downloadImages(p: Project, sourceIds?: Map<string, string>) {
    for (const img of p.referenceImages) {
      check()
      if (((await local.getImage(img.id))?.size ?? 0) > 0) {
        if (!sourceIds) await local.markImageSynced(img.id)
        await local.setImagePending(img.id, p.id, false)
        continue
      }
      const src = sourceIds?.get(img.id) ?? img.id
      let blob: I | null = null
      try {
        const own = await local.getImage(src)
        blob = own && own.size > 0 ? own : await remote.downloadImage(src)
      } catch (e) {
        if (opts.signal?.aborted) throw new SyncCancelledError()
        blob = null
        if (!isNetworkError(e)) result.errors.push({ id: p.id, message: `Fotografia "${img.name}": ${e instanceof Error ? e.message : String(e)}` })
      }
      if (blob && blob.size > 0) {
        await local.putImage(img.id, p.id, blob)
        if (!sourceIds) await local.markImageSynced(img.id)
        await local.setImagePending(img.id, p.id, false)
      } else {
        await local.setImagePending(img.id, p.id, true)
      }
    }
  }

  /* ---- operações por projeto ---- */

  async function pull(id: string, expectedLocalVersion: number | null): Promise<'ok' | 'deleted' | 'changed'> {
    const doc = await remote.get(id)
    check()
    if (!doc || doc.deleted || doc.data == null) return 'deleted'
    const p = migrateAndValidate(doc.data)
    assertSaneProject(p)
    if (p.id !== id) throw new Error('Projeto da nuvem com identificador divergente.')
    await downloadImages(p)
    check()
    const ok = await local.applyRemote(p, doc.revision, expectedLocalVersion)
    if (!ok) return 'changed'
    result.pulled.push(id)
    return 'ok'
  }

  /** Guarda uma versão como projeto novo (se ainda não existir) e a envia à nuvem. */
  async function preserveAsCopy(p: Project, copyId: string, imagesFromCloud: boolean) {
    const { project: copy, imageMap } = conflictCopy(p, copyId)
    const inverse = new Map([...imageMap].map(([from, to]) => [to, from]))
    if (imagesFromCloud) await downloadImages(copy, inverse)
    else {
      for (const [from, to] of imageMap) {
        const blob = await local.getImage(from)
        if (blob) await local.putImage(to, copy.id, blob)
      }
    }
    const created = await local.saveNewProject(copy)
    handled.add(copy.id)
    if (created) {
      try {
        await push(copy.id, 0)
      } catch (e) {
        if (e instanceof SyncCancelledError) throw e
        // A cópia já está salva neste aparelho; será enviada na próxima sincronização.
        result.errors.push({ id: copy.id, message: e instanceof Error ? e.message : String(e) })
      }
    }
    return copy.id
  }

  async function handleRemoteDeletion(id: string, meta: SyncMeta | undefined, remoteRevision: number | null) {
    const dirty = !meta || meta.dirty === 1
    if (dirty && !isPristineMeta(meta)) {
      const localP = await local.loadProject(id)
      if (localP) {
        const copyId = await preserveAsCopy(localP, `${id}~preservado-r${remoteRevision ?? 0}`, false)
        result.conflicts.push({ id, copyId, reason: 'excluido_em_outro' })
      }
    }
    if (await local.removeLocal(id, meta?.localVersion ?? null)) result.deletedLocal.push(id)
  }

  /** Conflito: alterado aqui e na nuvem. A versão da nuvem vira cópia; a local segue com o ID original. */
  async function resolveConflict(id: string, depth: number) {
    const doc = await remote.get(id)
    check()
    const meta = await local.getMeta(id)
    if (!doc || doc.deleted || doc.data == null) {
      await handleRemoteDeletion(id, meta, doc?.revision ?? null)
      return
    }
    const rp = migrateAndValidate(doc.data)
    const copyId = await preserveAsCopy(rp, `${id}~conflito-r${doc.revision}`, true)
    result.conflicts.push({ id, copyId, reason: 'editado_nos_dois' })
    await local.setRevision(id, doc.revision)
    await push(id, depth + 1)
  }

  async function push(id: string, depth: number): Promise<void> {
    if (depth > 3) throw new Error('Conflitos repetidos ao enviar o projeto; nova tentativa na próxima sincronização.')
    check()
    const p = await local.loadProject(id)
    const meta = await local.getMeta(id)
    if (!p || !meta) return
    await uploadImages(p)
    check()
    const prevOp = meta.pendingOp
    const op = prevOp && prevOp.localVersion === meta.localVersion ? prevOp : { opId: opts.newOpId(), localVersion: meta.localVersion }
    if (op !== prevOp) await local.setPendingOp(id, op)
    const res = await remote.push(p, meta.revision, op.opId)
    switch (res.status) {
      case 'ok':
        await local.ackPush(id, res.revision!, op.localVersion)
        if (!result.pushed.includes(id)) result.pushed.push(id)
        return
      case 'conflict':
        if (prevOp && res.lastOpId === prevOp.opId && res.revision != null) {
          // A revisão atual da nuvem é o nosso envio anterior (resposta perdida): apenas rebaseia.
          await local.setRevision(id, res.revision)
          return push(id, depth + 1)
        }
        return resolveConflict(id, depth)
      case 'deleted':
        return handleRemoteDeletion(id, meta, res.revision)
      case 'missing':
        // A nuvem não tem o projeto (e nunca houve lápide): envia como novo.
        await local.setRevision(id, null)
        return push(id, depth + 1)
    }
  }

  async function syncLocalProject(id: string) {
    let meta = metas.get(id)
    const r = remoteRows.get(id)

    // Migração de dados anteriores à Fase 1.1: adota a revisão se a nuvem não mudou desde então.
    let legacyChanged = false
    if (meta && meta.revision === null && meta.legacyBase) {
      if (r && !r.deleted && r.updatedAt === meta.legacyBase) {
        await local.setRevision(id, r.revision)
        meta = (await local.getMeta(id)) ?? meta
      } else if (r) legacyChanged = true
    }

    const rev = meta?.revision ?? null
    const dirty = !meta || meta.dirty === 1

    if (!r) {
      // Nunca enviado e sem nada a enviar (ex.: cópia inicial nunca editada).
      if (rev === null && (!dirty || isPristineMeta(meta))) return
      // Sem linha na nuvem (nem lápide): envia como novo, preservando o conteúdo local.
      if (rev !== null) await local.setRevision(id, null)
      await push(id, 0)
      return
    }
    // A revisão atual da nuvem é o nosso próprio envio anterior, cuja resposta se perdeu.
    if (meta?.pendingOp && r.lastOpId === meta.pendingOp.opId && !r.deleted) {
      if (meta.pendingOp.localVersion === meta.localVersion) {
        await local.ackPush(id, r.revision, meta.localVersion)
        return
      }
      await local.setRevision(id, r.revision)
      return push(id, 0)
    }
    const remoteChanged = legacyChanged || r.revision !== rev
    if (r.deleted) {
      await handleRemoteDeletion(id, meta, r.revision)
      return
    }
    if (!dirty && !remoteChanged) return
    if (dirty && !remoteChanged) return push(id, 0)
    if (!dirty && remoteChanged) {
      const st = await pull(id, meta?.localVersion ?? null)
      if (st === 'deleted') await handleRemoteDeletion(id, meta, r.revision)
      return
    }
    if (rev === null && !legacyChanged && isPristineMeta(meta)) {
      // Cópia inicial nunca editada com o mesmo ID de um projeto da nuvem: a nuvem prevalece.
      await pull(id, meta?.localVersion ?? null)
      return
    }
    return resolveConflict(id, 0)
  }

  async function syncLocalDeletion(meta: SyncMeta) {
    const id = meta.id
    const r = remoteRows.get(id)
    if (!r || r.deleted) {
      if (r?.deleted && meta.imageIds?.length) await remote.deleteImages?.(meta.imageIds).catch(() => undefined)
      await local.forgetDeleted(id)
      return
    }
    let base = meta.revision
    if (base === null && meta.legacyBase && r.updatedAt === meta.legacyBase) base = r.revision
    if (base === null) {
      // Exclusão de algo que a nuvem não conhecia nesta versão: a nuvem tem outra versão; restaura-a.
      await local.forgetDeleted(id)
      const st = await pull(id, null)
      if (st === 'ok') result.conflicts.push({ id, copyId: null, reason: 'excluido_aqui_editado_em_outro' })
      return
    }
    const prevOp = meta.pendingOp
    const op = prevOp ?? { opId: opts.newOpId(), localVersion: meta.localVersion }
    if (!prevOp) await local.setPendingOp(id, op)
    const res = await remote.remove(id, base, op.opId)
    if (res.status === 'ok' || res.status === 'missing' || res.status === 'deleted') {
      result.deletedRemote.push(id)
      if (meta.imageIds?.length) await remote.deleteImages?.(meta.imageIds).catch(() => undefined)
      await local.forgetDeleted(id)
      return
    }
    // Alterado em outro aparelho depois da exclusão feita aqui: a versão da nuvem volta a aparecer.
    await local.forgetDeleted(id)
    const st = await pull(id, null)
    if (st === 'ok') result.conflicts.push({ id, copyId: null, reason: 'excluido_aqui_editado_em_outro' })
  }

  const guard = async (id: string, fn: () => Promise<unknown>) => {
    try {
      await fn()
    } catch (e) {
      if (e instanceof SyncCancelledError) throw e
      if (opts.signal?.aborted) throw new SyncCancelledError()
      result.errors.push({ id, message: e instanceof Error ? e.message : String(e) })
    }
  }

  for (const id of localIds) {
    check()
    handled.add(id)
    await guard(id, () => syncLocalProject(id))
  }

  for (const meta of metas.values()) {
    if (meta.deleted !== 1 || handled.has(meta.id) || localIds.includes(meta.id)) continue
    check()
    handled.add(meta.id)
    await guard(meta.id, () => syncLocalDeletion(meta))
  }

  for (const r of remoteRows.values()) {
    if (handled.has(r.id) || r.deleted) continue
    check()
    handled.add(r.id)
    // 'changed' = criado localmente durante a sincronização com o mesmo ID: trata na próxima rodada.
    await guard(r.id, () => pull(r.id, null))
  }

  // Fotografias que ficaram pendentes em sincronizações anteriores.
  for (const pend of await local.listPendingImages()) {
    check()
    await guard(pend.projectId, async () => {
      if (((await local.getImage(pend.id))?.size ?? 0) > 0) {
        await local.setImagePending(pend.id, pend.projectId, false)
        return
      }
      const blob = await remote.downloadImage(pend.id)
      if (blob && blob.size > 0) {
        await local.putImage(pend.id, pend.projectId, blob)
        await local.markImageSynced(pend.id)
        await local.setImagePending(pend.id, pend.projectId, false)
      }
    })
  }
  result.pendingImages = (await local.listPendingImages()).length
  return result
}
