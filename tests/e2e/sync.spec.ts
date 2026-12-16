/**
 * Sincronização notebook ↔ celular com a nuvem simulada (rotas do Supabase interceptadas, ver ./cloud.ts):
 * login, envio do projeto editado no notebook e abertura do mesmo projeto no celular.
 */
import { expect, test, type Page } from '@playwright/test'
import { project } from './helpers'

import { Cloud, USER_A as USER } from './cloud'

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
