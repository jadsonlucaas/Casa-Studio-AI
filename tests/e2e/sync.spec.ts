/**
 * Sincronização notebook ↔ celular com a nuvem simulada (rotas do Supabase interceptadas):
 * login, envio do projeto editado no notebook e abertura do mesmo projeto no celular.
 */
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'
import { project } from './helpers'

const BASE = 'https://ialfasjhgkuyvzgrsxku.supabase.co'
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'teste@exemplo.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }

function fakeJwt() {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.assinatura`
}

/** Nuvem em memória compartilhada pelos dois "aparelhos". */
class Cloud {
  rows = new Map<string, { data: unknown; updated_at: string; deleted: boolean }>()
  clock = Date.parse('2030-01-01T00:00:00Z')

  async attach(ctx: BrowserContext) {
    await ctx.route(`${BASE}/**`, (route) => this.handle(route))
  }

  private json(route: Route, body: unknown, status = 200) {
    return route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
  }

  private handle(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const wantsObject = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (url.pathname === '/auth/v1/token') {
      return this.json(route, { access_token: fakeJwt(), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: USER })
    }
    if (url.pathname === '/auth/v1/user') return this.json(route, USER)
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 })
    if (url.pathname === '/rest/v1/projects') {
      const idEq = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (req.method() === 'GET') {
        const rows = [...this.rows].filter(([id]) => !idEq || id === idEq).map(([id, r]) => ({ id, ...r }))
        if (wantsObject) return rows[0] ? this.json(route, rows[0]) : this.json(route, { code: 'PGRST116', message: 'no rows' }, 406)
        return this.json(route, rows)
      }
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as { id: string; data: unknown; deleted: boolean }
        const updated_at = new Date((this.clock += 1000)).toISOString()
        this.rows.set(body.id, { data: body.data, updated_at, deleted: body.deleted })
        return this.json(route, wantsObject ? { updated_at } : [{ updated_at }], 201)
      }
    }
    if (url.pathname.startsWith('/storage/')) return this.json(route, { Key: 'ok' })
    return this.json(route, { message: 'não simulado' }, 404)
  }
}

async function open(page: Page) {
  await page.goto('/')
  await expect(page.getByTestId('app-ready')).toBeVisible({ timeout: 30_000 })
}

async function login(page: Page) {
  await page.getByTestId('btn-sync').click()
  await expect(page.getByTestId('sync-dialog')).toBeVisible()
  await page.getByTestId('sync-email-input').fill(USER.email)
  await page.getByTestId('sync-password-input').fill('segredo123')
  await page.getByTestId('sync-submit').click()
  await expect(page.getByTestId('sync-email')).toHaveText(USER.email)
}

test('o que é salvo no notebook aparece no celular', async ({ browser }) => {
  const cloud = new Cloud()

  // Notebook: entra, edita o projeto e sincroniza
  const notebook = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await cloud.attach(notebook)
  const nb = await notebook.newPage()
  await open(nb)
  await login(nb)
  await expect(nb.getByTestId('sync-status')).toContainText('Sincronizado', { timeout: 15_000 })
  expect(cloud.rows.size).toBe(0) // cópia inicial não editada não é enviada
  await nb.keyboard.press('Escape')
  await nb.getByTestId('project-name').dblclick()
  await nb.getByTestId('project-name-input').fill('Casa sincronizada')
  await nb.getByTestId('project-name-input').press('Enter')
  await expect.poll(() => cloud.rows.size, { timeout: 15_000 }).toBe(1)
  const sent = (await project(nb)) as unknown as { id: string; name: string }
  expect(sent.name).toBe('Casa sincronizada')

  // Celular: abre o app (com a cópia inicial dele), entra e recebe o projeto do notebook
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await cloud.attach(phone)
  const ph = await phone.newPage()
  await open(ph)
  await expect(ph.getByTestId('app-ready')).toHaveAttribute('data-layout', 'mobile')
  await login(ph)
  await expect.poll(async () => ((await project(ph)) as unknown as { id: string }).id, { timeout: 15_000 }).toBe(sent.id)
  const got = await project(ph)
  expect(got).toEqual(await project(nb))
  await ph.getByTestId('sheet-close').or(ph.getByRole('button', { name: 'Fechar' })).first().click()
  await expect(ph.getByTestId('project-name')).toContainText('Casa sincronizada')
  await ph.screenshot({ path: 'test-results/sync-celular.png' })

  await notebook.close()
  await phone.close()
})

test('digitar e-mail e senha não tira o foco do campo', async ({ page }) => {
  await open(page)
  await page.getByTestId('btn-sync').click()
  await page.getByTestId('sync-mode-create').click()
  await page.getByTestId('sync-email-input').click()
  await page.keyboard.type('alguem@exemplo.com')
  await page.getByTestId('sync-password-input').click()
  await page.keyboard.type('segredo123')
  await expect(page.getByTestId('sync-email-input')).toHaveValue('alguem@exemplo.com')
  await expect(page.getByTestId('sync-password-input')).toHaveValue('segredo123')
  await expect(page.getByTestId('sync-password-input')).toBeFocused()
})
