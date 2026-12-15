import * as SQLite from 'expo-sqlite'
import { migrateAndValidate } from '@shared/domain/migrations'
import type { Project } from '@shared/domain/schema'
import type { ProjectRepository, ProjectSummary } from './types'

const DB_NAME = 'casa-studio-ai.db'

/** Versão do esquema SQLite (independente do esquema do projeto, que é versionado pelo domínio). */
const DB_VERSION = 1

interface ProjectRow {
  id: string
  name: string
  updated_at: string
  layout_label: string
  parent_project_id: string | null
  item_count: number
}

/**
 * Banco local SQLite. Os projetos ficam como JSON validado (o mesmo formato da web),
 * com colunas auxiliares para listagem rápida sem desserializar todo o conteúdo.
 */
export class SQLiteProjectRepository implements ProjectRepository {
  private db: SQLite.SQLiteDatabase | null = null
  private opening: Promise<SQLite.SQLiteDatabase> | null = null

  constructor(private readonly name = DB_NAME) {}

  private async open(): Promise<SQLite.SQLiteDatabase> {
    if (this.db) return this.db
    if (!this.opening) {
      this.opening = (async () => {
        const db = await SQLite.openDatabaseAsync(this.name)
        await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
        const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
        const current = row?.user_version ?? 0
        if (current < 1) {
          await db.execAsync(`
            CREATE TABLE IF NOT EXISTS projects (
              id TEXT PRIMARY KEY NOT NULL,
              name TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              layout_label TEXT NOT NULL DEFAULT 'Original',
              parent_project_id TEXT,
              item_count INTEGER NOT NULL DEFAULT 0,
              data TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at);
            CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
          `)
        }
        if (current !== DB_VERSION) await db.execAsync(`PRAGMA user_version = ${DB_VERSION}`)
        this.db = db
        return db
      })()
    }
    return this.opening
  }

  async init() {
    await this.open()
  }

  async save(p: Project) {
    const db = await this.open()
    await db.runAsync(
      `INSERT INTO projects (id, name, updated_at, layout_label, parent_project_id, item_count, data)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at,
         layout_label = excluded.layout_label, parent_project_id = excluded.parent_project_id,
         item_count = excluded.item_count, data = excluded.data`,
      p.id,
      p.name,
      p.updatedAt,
      p.layout.label,
      p.layout.parentProjectId,
      p.items.length,
      JSON.stringify(p),
    )
  }

  async load(id: string) {
    const db = await this.open()
    const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM projects WHERE id = ?', id)
    if (!row) return null
    return migrateAndValidate(JSON.parse(row.data))
  }

  async list(): Promise<ProjectSummary[]> {
    const db = await this.open()
    const rows = await db.getAllAsync<ProjectRow>(
      'SELECT id, name, updated_at, layout_label, parent_project_id, item_count FROM projects ORDER BY updated_at DESC',
    )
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
    const db = await this.open()
    const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM projects')
    return row?.n ?? 0
  }

  async remove(id: string) {
    const db = await this.open()
    await db.runAsync('DELETE FROM projects WHERE id = ?', id)
  }

  async getMeta<T>(key: string, fallback: T): Promise<T> {
    const db = await this.open()
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)
    if (!row) return fallback
    try {
      return JSON.parse(row.value) as T
    } catch {
      return fallback
    }
  }

  async setMeta(key: string, value: unknown) {
    const db = await this.open()
    await db.runAsync(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify(value ?? null),
    )
  }
}
