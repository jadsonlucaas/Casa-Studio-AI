/**
 * Fase 1.1 — testes de ponta a ponta no navegador (Chromium):
 * isolamento entre contas (T08/T27), salvamento e recuperação (T11/T12/T25), navegação 3D pelo teclado (T15)
 * e regressão das medidas confirmadas.
 */
import { expect, test, type Page } from '@playwright/test'
import { Cloud, USER_A, USER_B, type FakeUser } from './cloud'
import { openApp, project } from './helpers'

async function login(page: Page, u: FakeUser) {
  if (!(await page.getByTestId('sync-dialog').isVisible())) await page.getByTestId('btn-sync').click()
  await expect(page.getByTestId('sync-dialog')).toBeVisible()
  await page.getByTestId('sync-email-input').fill(u.email)
  await page.getByTestId('sync-password-input').fill('segredo123')
  await page.getByTestId('sync-submit').click()
  await expect(page.getByTestId('sync-email')).toHaveText(u.email)
}

async function logout(page: Page) {
  await page.getByTestId('sync-signout').click()
  await expect(page.getByTestId('sync-email-input')).toBeVisible({ timeout: 15_000 })
}

async function rename(page: Page, name: string) {
  await page.getByTestId('project-name').dblclick()
  await page.getByTestId('project-name-input').fill(name)
  await page.getByTestId('project-name-input').press('Enter')
}

async function projectNames(page: Page) {
  await page.getByTestId('btn-open').click()
  const rows = page.getByTestId('project-row')
  await expect(rows.first()).toBeVisible()
  const names = await rows.allInnerTexts()
  await page.keyboard.press('Escape')
  return names.join('\n')
}

test('T08: sair da conta A e entrar na conta B não mostra nem envia nada da conta A', async ({ browser }) => {
  const cloud = new Cloud()
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await cloud.attach(ctx)
  const page = await ctx.newPage()
  await openApp(page)

  // Projeto criado sem conta (espaço local).
  await rename(page, 'Projeto sem conta')
  await expect(page.getByTestId('save-status')).toContainText('Salvo localmente', { timeout: 10_000 })

  // Conta A: o projeto sem conta NÃO é enviado automaticamente.
  await login(page, USER_A)
  await expect(page.getByTestId('sync-status')).toContainText('Sincronizado', { timeout: 15_000 })
  await expect(page.getByTestId('sync-local-import')).toBeVisible()
  expect(cloud.rowsOf(USER_A).size).toBe(0)
  await page.keyboard.press('Escape')
  await rename(page, 'Privado da conta A')
  await expect.poll(() => cloud.rowsOf(USER_A).size, { timeout: 15_000 }).toBe(1)

  // Sai da conta A: volta ao espaço sem conta.
  await page.getByTestId('btn-sync').click()
  await logout(page)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('project-name')).toContainText('Projeto sem conta', { timeout: 10_000 })
  expect(await projectNames(page)).not.toContain('Privado da conta A')

  // Conta B: nada da conta A aparece, e nada é enviado para B.
  await login(page, USER_B)
  await expect(page.getByTestId('sync-status')).toContainText('Sincronizado', { timeout: 15_000 })
  await page.keyboard.press('Escape')
  const namesB = await projectNames(page)
  expect(namesB).not.toContain('Privado da conta A')
  expect(namesB).not.toContain('Projeto sem conta')
  expect(cloud.rowsOf(USER_B).size).toBe(0)
  expect(cloud.writes.filter((w) => w.user === USER_B.id)).toEqual([])
  // A conta A continua com exatamente o que ela enviou.
  expect([...cloud.rowsOf(USER_A).values()].map((r) => (r.data as { name: string }).name)).toEqual(['Privado da conta A'])

  // Ao voltar para A, os projetos de A estão lá (salvos no espaço de A neste aparelho).
  await page.getByTestId('btn-sync').click()
  await logout(page)
  await login(page, USER_A)
  await page.keyboard.press('Escape')
  await expect.poll(() => projectNames(page), { timeout: 15_000 }).toContain('Privado da conta A')
  await ctx.close()
})

test('T27: trocar de conta com sincronização em andamento não vaza dados entre contas', async ({ browser }) => {
  const cloud = new Cloud()
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await cloud.attach(ctx)
  const page = await ctx.newPage()
  await openApp(page)
  await login(page, USER_A)
  await expect(page.getByTestId('sync-status')).toContainText('Sincronizado', { timeout: 15_000 })
  await page.keyboard.press('Escape')
  cloud.writeDelay = 2500 // gravações lentas: a troca acontece no meio do envio
  await rename(page, 'Conta A em envio')
  await expect.poll(() => cloud.writes.length, { timeout: 15_000 }).toBeGreaterThan(0)
  await page.getByTestId('btn-sync').click()
  await logout(page)
  cloud.writeDelay = 0
  await login(page, USER_B)
  await page.keyboard.press('Escape')
  await rename(page, 'Conta B')
  await expect.poll(() => cloud.rowsOf(USER_B).size, { timeout: 15_000 }).toBe(1)
  const bNames = [...cloud.rowsOf(USER_B).values()].map((r) => (r.data as { name: string }).name)
  expect(bNames).toEqual(['Conta B'])
  expect(cloud.writes.filter((w) => w.user === USER_B.id).every((w) => w.name !== 'Conta A em envio')).toBe(true)
  expect([...cloud.rowsOf(USER_A).values()].every((r) => (r.data as { name: string }).name !== 'Conta B')).toBe(true)
  await ctx.close()
})

test('T11/T12: alteração não gravada no banco é recuperada após fechar a página de repente', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  const page = await ctx.newPage()
  await openApp(page)
  // Simula um encerramento antes do IndexedDB concluir: as gravações ficam travadas.
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put
    ;(window as unknown as { __restorePut: () => void }).__restorePut = () => (IDBObjectStore.prototype.put = orig)
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('travado para o teste', 'UnknownError')
    }
  })
  await rename(page, 'Editado antes de fechar')
  await page.waitForTimeout(400)
  await page.close({ runBeforeUnload: true })

  const again = await ctx.newPage()
  await openApp(again)
  await expect(again.getByTestId('project-name')).toContainText('Editado antes de fechar', { timeout: 10_000 })
  await expect(again.getByTestId('save-status')).toContainText('Salvo localmente')
  // Fecha e reabre de novo ("reiniciar"): continua lá, agora vindo do banco.
  await again.close()
  const third = await ctx.newPage()
  await openApp(third)
  await expect(third.getByTestId('project-name')).toContainText('Editado antes de fechar')
  await ctx.close()
})

test('T25: falha de gravação é informada e recuperada automaticamente, sem mostrar "salvo" antes da hora', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put
    ;(window as unknown as { __restorePut: () => void }).__restorePut = () => (IDBObjectStore.prototype.put = orig)
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('QuotaExceededError simulado', 'QuotaExceededError')
    }
  })
  await rename(page, 'Com falha de gravação')
  await expect(page.getByTestId('save-status')).toContainText('Erro ao salvar', { timeout: 10_000 })
  await expect(page.getByTestId('save-status')).not.toContainText('Salvo localmente')
  await page.evaluate(() => (window as unknown as { __restorePut: () => void }).__restorePut())
  await expect(page.getByTestId('save-status')).toContainText('Salvo localmente', { timeout: 15_000 })
  await page.reload()
  await expect(page.getByTestId('project-name')).toContainText('Com falha de gravação', { timeout: 30_000 })
})

test('T15: caminhar pelo teclado na perspectiva interna respeita paredes', async ({ page }) => {
  await openApp(page)
  await page.getByTestId('view-3d').click()
  await page.getByTestId('cam-interna').click()
  await page.waitForTimeout(400)
  const viewer = page.getByTestId('viewer-3d')
  await viewer.hover()
  const cam = () => page.evaluate(() => window.__CASA_3D__!.camera()!)
  const c0 = await cam()
  // Para a frente (rumo à cozinha) com Shift: passos de 0,5 m.
  for (let i = 0; i < 25; i++) await page.keyboard.press('Shift+ArrowUp')
  await page.waitForTimeout(200)
  const c1 = await cam()
  expect(c1.z).toBeLessThan(c0.z)
  // A parede divisória (face em y = 3,45) ou um móvel cadastrado param o corpo antes; nunca do outro lado.
  expect(c1.z).toBeGreaterThanOrEqual(3.45 + 0.2 - 0.01)
  // Para a direita até a parede lateral (face em x = 3,00).
  for (let i = 0; i < 25; i++) await page.keyboard.press('Shift+ArrowRight')
  await page.waitForTimeout(200)
  const c2 = await cam()
  expect(c2.x).toBeLessThanOrEqual(3 - 0.2 + 0.01)
  // Para trás até a fachada (face em y = 7,25).
  for (let i = 0; i < 40; i++) await page.keyboard.press('Shift+ArrowDown')
  await page.waitForTimeout(200)
  const c3 = await cam()
  expect(c3.z).toBeLessThanOrEqual(7.25 - 0.2 + 0.01)
})

test('Regressão: medidas confirmadas da residência permanecem idênticas após salvar, exportar/importar e reabrir', async ({ page }) => {
  await openApp(page)
  const p0 = await project(page)
  const dims = (p: Awaited<ReturnType<typeof project>>) => {
    const area = (poly: { x: number; y: number }[]) => Math.abs(poly.reduce((a, q, i) => a + q.x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * q.y, 0)) / 2
    const sala = p.rooms.find((r) => r.name.toLowerCase().includes('sala'))!
    const coz = p.rooms.find((r) => r.name.toLowerCase().includes('cozinha'))!
    const mesa = p.items.find((i) => i.catalogId === 'mesa_jantar')!
    return { sala: Math.round(area(sala.polygon) * 100) / 100, cozinha: Math.round(area(coz.polygon) * 100) / 100, mesa: [mesa.width, mesa.depth] }
  }
  expect(dims(p0)).toEqual({ sala: 11.4, cozinha: 9.9, mesa: [1.3, 0.8] })
  await page.reload()
  await expect(page.getByTestId('app-ready')).toBeVisible({ timeout: 30_000 })
  const p1 = await project(page)
  expect(p1.walls).toEqual(p0.walls)
  expect(p1.rooms).toEqual(p0.rooms)
  expect(dims(p1)).toEqual(dims(p0))
})
