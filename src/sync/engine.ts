/**
 * Sincronização do banco local da WEB (IndexedDB) com a nuvem.
 * As regras ficam no motor compartilhado (./core.ts), usado também pelo aplicativo nativo.
 */
import { db, DexieSyncStore, type CasaDB } from '../persistence/db'
import { syncOnce as coreSync, type SyncRemote, type SyncResult } from './core'

export type { RemoteRow, SyncRemote, SyncResult, WriteResult, SyncConflict, SyncMeta } from './core'
export { SyncCancelledError, CONFLICT_SUFFIX } from './core'

export function newOpId(): string {
  return crypto.randomUUID()
}

/** Executa uma rodada de sincronização no banco indicado (por padrão, o do espaço ativo). */
export function syncOnce(remote: SyncRemote, opts?: { db?: CasaDB; signal?: { aborted: boolean } }): Promise<SyncResult> {
  return coreSync(remote, new DexieSyncStore(opts?.db ?? db), { signal: opts?.signal, newOpId })
}
