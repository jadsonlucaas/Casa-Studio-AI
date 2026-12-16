import * as SQLite from 'expo-sqlite'
import { migrateAndValidate } from '@shared/domain/migrations'
import { uid } from '@shared/domain/factory'
import type { Project } from '@shared/domain/schema'
import {
  ensureSqlSchema,
  sqlDeleteProject,
  sqlLocalVersion,
  sqlPendingCount,
  sqlSaveProject,
  SqlSyncStore,
  type SqlDatabase,
  type SqlImageAccess,
  type SqlParam,
} from '@shared/sync/sqlStore'
import { notifyLocalChange } from './changes'
import type { ImageStore, NativeImage, ProjectRepository, ProjectSummary, SaveOptions, SaveResult } from './types'

export const LOCAL_DB_NAME = 'casa-studio-ai.db'

/** Versão do esquema SQLite (independente do esquema do projeto, que é versionado pelo domínio). */
const DB_VERSION = 2

interface ProjectRow {
  id: string
  name: string
  updated_at: string
  layout_label: string
  parent_project_id: string | null
  item_count: number
}

/** Adapta o expo-sqlite à interface mínima usada pelo código compartilhado. */
function wrap(db: SQLite.SQLiteDatabase): SqlDatabase {
  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: (sql, ...params: SqlParam[]) => db.runAsync(sql, params),
    getFirstAsync: <T>(sql: string, ...params: SqlParam[]) => db.getFirstAsync<T>(sql, params),
    getAllAsync: <T>(sql: string, ...params: SqlParam[]) => db.getAllAsync<T>(sql, params),
    withTransactionAsync: (fn) => db.withTransactionAsync(fn),
  }
}

/** Fotografias do app vistas pela sincronização (base64). */
export function imageAccess(images: ImageStore): SqlImageAccess<NativeImage> {
  return {
    async get(id) {
      const r = await images.readBase64(id)
      return r ? { base64: r.base64, type: r.mime, size: Math.floor((r.base64.length * 3) / 4) } : null
    },
    put: (id, projectId, img) => images.writeBase64(id, projectId, img.base64, img.type || 'image/jpeg'),
    removeProject: (projectId) => images.removeProject(projectId),
  }
}

/**
 * Banco local SQLite. Os projetos ficam como JSON validado (o mesmo formato da web),
 * com colunas auxiliares para listagem rápida e o controle de sincronização da Fase 1.1.
 * Cada identidade (sem conta / cada conta) tem o SEU arquivo de banco.
 */
export class SQLiteProjectRepository implements ProjectRepository {
  private db: SQLite.SQLiteDatabase | null = null
  private sql: SqlDatabase | null = null
  private opening: Promise<SqlDatabase> | null = null
  private readonly name: string
  private readonly images: (() => ImageStore) | null

  /** `images`: fotografias do mesmo espaço (usadas ao salvar uma cópia em conflito). */
  constructor(name = LOCAL_DB_NAME, images: (() => ImageStore) | null = null) {
    this.name = name
    this.images = images
  }

  private async open(): Promise<SqlDatabase> {
    if (this.sql) return this.sql
    if (!this.opening) {
      this.opening = (async () => {
        const db = await SQLite.openDatabaseAsync(this.name)
        await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;')
        const sql = wrap(db)
        // v1 → v2: só ACRESCENTA tabelas de sincronização; nenhum projeto é alterado.
        await ensureSqlSchema(sql)
        const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
        if ((row?.user_version ?? 0) !== DB_VERSION) await db.execAsync(`PRAGMA user_version = ${DB_VERSION}`)
        this.db = db
        this.sql = sql
        return sql
      })()
    }
    return this.opening
  }

  async init() {
    await this.open()
  }

  async save(p: Project, opts?: SaveOptions): Promise<SaveResult> {
    const sql = await this.open()
    const res = await sqlSaveProject(sql, p, { ...opts, newId: uid, images: this.images ? imageAccess(this.images()) : undefined })
    if (!opts?.pristine) notifyLocalChange()
    return res
  }

  async load(id: string) {
    const sql = await this.open()
    const row = await sql.getFirstAsync<{ data: string }>('SELECT data FROM projects WHERE id = ?', id)
    if (!row) return null
    return migrateAndValidate(JSON.parse(row.data))
  }

  async list(): Promise<ProjectSummary[]> {
    const sql = await this.open()
    const rows = await sql.getAllAsync<ProjectRow>('SELECT id, name, updated_at, layout_label, parent_project_id, item_count FROM projects ORDER BY updated_at DESC')
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      updatedAt: r.updated_at,
      layoutLabel: r.layout_label,
      parentProjectId: r.parent_project_id,
      itemCount: r.item_count,
    }))
  }

  async count() {
    const sql = await this.open()
    const row = await sql.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM projects')
    return row?.n ?? 0
  }

  async remove(id: string) {
    await sqlDeleteProject(await this.open(), id)
    notifyLocalChange()
  }

  async getMeta<T>(key: string, fallback: T): Promise<T> {
    const sql = await this.open()
    const row = await sql.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)
    if (!row) return fallback
    try {
      return JSON.parse(row.value) as T
    } catch {
      return fallback
    }
  }

  async setMeta(key: string, value: unknown) {
    const sql = await this.open()
    await sql.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value ?? null))
  }

  async localVersion(id: string) {
    return sqlLocalVersion(await this.open(), id)
  }

  async pendingCount() {
    return sqlPendingCount(await this.open())
  }

  syncStore(images: ImageStore) {
    return new SqlSyncStore<NativeImage>(() => this.open(), imageAccess(images))
  }

  async close() {
    const db = this.db
    this.db = null
    this.sql = null
    this.opening = null
    await db?.closeAsync().catch(() => undefined)
  }
}
