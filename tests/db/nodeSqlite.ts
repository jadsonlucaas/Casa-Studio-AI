/**
 * SQLite real (node:sqlite) com a mesma interface mínima do expo-sqlite usada pelo app nativo.
 * Permite testar, fora do aparelho, o armazenamento e a sincronização do app contra o servidor.
 */
import { DatabaseSync } from 'node:sqlite'
import type { SqlDatabase, SqlParam } from '../../src/sync/sqlStore'

export class NodeSqlite implements SqlDatabase {
  readonly db: DatabaseSync
  private depth = 0
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path)
  }
  async execAsync(sql: string) {
    this.db.exec(sql)
  }
  async runAsync(sql: string, ...params: SqlParam[]) {
    return this.db.prepare(sql).run(...params)
  }
  async getFirstAsync<T>(sql: string, ...params: SqlParam[]) {
    return (this.db.prepare(sql).get(...params) as T | undefined) ?? null
  }
  async getAllAsync<T>(sql: string, ...params: SqlParam[]) {
    return this.db.prepare(sql).all(...params) as T[]
  }
  async withTransactionAsync(fn: () => Promise<void>) {
    if (this.depth++ === 0) this.db.exec('BEGIN')
    try {
      await fn()
      if (this.depth === 1) this.db.exec('COMMIT')
    } catch (e) {
      if (this.depth === 1) this.db.exec('ROLLBACK')
      throw e
    } finally {
      this.depth--
    }
  }
}
