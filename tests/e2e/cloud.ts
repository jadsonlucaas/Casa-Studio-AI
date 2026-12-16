/**
 * Nuvem SIMULADA para os testes de navegador (o container de testes não acessa *.supabase.co).
 * Segue o mesmo protocolo das funções SQL reais (revisão + opId + lápide) e o isolamento por
 * usuário do token, como o RLS faria. A lógica real do servidor é testada contra Postgres em
 * tests/integration; aqui o objetivo é exercitar a interface completa (login, troca de conta etc.).
 */
import type { BrowserContext, Route } from '@playwright/test'

export const BASE = 'https://ialfasjhgkuyvzgrsxku.supabase.co'

export interface FakeUser {
  id: string
  email: string
}
export const USER_A: FakeUser = { id: '11111111-1111-4111-8111-111111111111', email: 'teste@exemplo.com' }
export const USER_B: FakeUser = { id: '22222222-2222-4222-8222-222222222222', email: 'outra@exemplo.com' }

function userObj(u: FakeUser) {
  return { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
}

function fakeJwt(u: FakeUser) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.assinatura`
}

export interface Row {
  data: unknown
  revision: number
  deleted: boolean
  last_op_id: string | null
  updated_at: string
}

export class Cloud {
  users = [USER_A, USER_B]
  /** Linhas por usuário (user_id → id → linha). */
  byUser = new Map<string, Map<string, Row>>()
  images = new Map<string, Buffer>()
  clock = Date.parse('2030-01-01T00:00:00Z')
  /** Atraso artificial (ms) aplicado às gravações, para testar ações durante a sincronização. */
  writeDelay = 0
  /** Registro de todas as gravações recebidas: quem enviou e qual projeto. */
  writes: { user: string; id: string; name: string }[] = []

  rowsOf(u: FakeUser) {
    let m = this.byUser.get(u.id)
    if (!m) this.byUser.set(u.id, (m = new Map()))
    return m
  }
  /** Compatibilidade com os testes anteriores (conta A). */
  get rows() {
    return this.rowsOf(USER_A)
  }

  async attach(ctx: BrowserContext) {
    await ctx.route(`${BASE}/**`, (route) => this.handle(route))
  }

  private json(route: Route, body: unknown, status = 200) {
    return route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
  }

  private who(route: Route): FakeUser | null {
    const auth = route.request().headers()['authorization'] ?? ''
    const token = auth.replace(/^Bearer /, '')
    const parts = token.split('.')
    if (parts.length !== 3) return null
    try {
      const sub = JSON.parse(Buffer.from(parts[1], 'base64url').toString()).sub
      return this.users.find((u) => u.id === sub) ?? null
    } catch {
      return null
    }
  }

  private async handle(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const wantsObject = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (url.pathname === '/auth/v1/token') {
      const body = (req.postDataJSON() ?? {}) as { email?: string }
      const u = this.users.find((x) => x.email === body.email) ?? USER_A
      return this.json(route, { access_token: fakeJwt(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `r-${u.id}`, user: userObj(u) })
    }
    const me = this.who(route)
    if (url.pathname === '/auth/v1/user') return me ? this.json(route, userObj(me)) : this.json(route, { message: 'invalid' }, 401)
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 })
    if (!me) return this.json(route, { code: '42501', message: 'permission denied' }, 401)

    if (url.pathname === '/rest/v1/projects' && req.method() === 'GET') {
      const idEq = url.searchParams.get('id')?.replace(/^eq\./, '')
      const userEq = url.searchParams.get('user_id')?.replace(/^eq\./, '')
      // RLS: só as linhas do próprio usuário, qualquer que seja o filtro pedido.
      const rows = [...this.rowsOf(me)]
        .filter(([id]) => !idEq || id === idEq)
        .filter(() => !userEq || userEq === me.id)
        .map(([id, r]) => ({ id, user_id: me.id, ...r }))
      if (wantsObject) return rows[0] ? this.json(route, rows[0]) : this.json(route, { code: 'PGRST116', message: 'no rows' }, 406)
      return this.json(route, rows)
    }
    if (url.pathname === '/rest/v1/projects') return this.json(route, { code: '42501', message: 'permission denied for table projects' }, 403)

    if (url.pathname === '/rest/v1/rpc/casa_push_project' || url.pathname === '/rest/v1/rpc/casa_delete_project') {
      if (this.writeDelay) await new Promise((r) => setTimeout(r, this.writeDelay))
      const a = req.postDataJSON() as { p_id: string; p_base_revision: number | null; p_name?: string; p_data?: { id: string }; p_op_id: string }
      const rows = this.rowsOf(me)
      const r = rows.get(a.p_id)
      const out = (status: string, row?: Row) => this.json(route, [{ status, revision: row?.revision ?? null, last_op_id: row?.last_op_id ?? null, updated_at: row?.updated_at ?? null }])
      const tick = () => new Date((this.clock += 1000)).toISOString()
      if (url.pathname.endsWith('casa_push_project')) {
        if (!a.p_data || a.p_data.id !== a.p_id) return this.json(route, { message: 'documento de projeto inválido' }, 400)
        this.writes.push({ user: me.id, id: a.p_id, name: a.p_name ?? '' })
        if (!r) {
          if (a.p_base_revision !== null) return out('missing')
          const row: Row = { data: a.p_data, revision: 1, deleted: false, last_op_id: a.p_op_id, updated_at: tick() }
          rows.set(a.p_id, row)
          return out('ok', row)
        }
        if (r.last_op_id === a.p_op_id) return out('ok', r)
        if (a.p_base_revision === null || r.revision !== a.p_base_revision) return out(r.deleted ? 'deleted' : 'conflict', r)
        if (r.deleted) return out('deleted', r)
        const row: Row = { data: a.p_data, revision: r.revision + 1, deleted: false, last_op_id: a.p_op_id, updated_at: tick() }
        rows.set(a.p_id, row)
        return out('ok', row)
      }
      if (!r) return out('missing')
      if (r.last_op_id === a.p_op_id || r.deleted) return out('ok', r)
      if (a.p_base_revision === null || r.revision !== a.p_base_revision) return out('conflict', r)
      const row: Row = { data: null, revision: r.revision + 1, deleted: true, last_op_id: a.p_op_id, updated_at: tick() }
      rows.set(a.p_id, row)
      return out('ok', row)
    }

    if (url.pathname.startsWith('/storage/v1/object/')) {
      const path = decodeURIComponent(url.pathname.replace(/^\/storage\/v1\/object\/(authenticated\/|public\/)?project-images\//, ''))
      if (path.split('/')[0] !== me.id) return this.json(route, { statusCode: '403', message: 'new row violates row-level security policy' }, 403)
      if (req.method() === 'POST' || req.method() === 'PUT') {
        this.images.set(path, req.postDataBuffer() ?? Buffer.alloc(0))
        return this.json(route, { Key: `project-images/${path}` })
      }
      if (req.method() === 'GET') {
        const b = this.images.get(path)
        return b ? route.fulfill({ status: 200, body: b, headers: { 'access-control-allow-origin': '*', 'content-type': 'image/png' } }) : this.json(route, { statusCode: '404', message: 'Object not found' }, 400)
      }
    }
    return this.json(route, { message: 'não simulado' }, 404)
  }
}
