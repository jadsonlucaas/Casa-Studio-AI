import { expect, test } from '@playwright/test'
import { clickWorld, openApp, project } from './helpers'

type O = { id: string; kind: string; wallId: string; offset: number; width: number; blindex?: string; centerOpening?: boolean; finish: { materialId: string } }
const openings = async (page: Parameters<typeof project>[0]) => ((await project(page)) as unknown as { openings: O[] }).openings

test('Blindex: insere porta e janela de vidro temperado e troca o modo no painel', async ({ page }) => {
  const errors = await openApp(page)
  const p = await project(page)
  // Uma parede comprida da casa, num ponto sem abertura.
  const w = p.walls.find((x) => Math.hypot(x.end.x - x.start.x, x.end.y - x.start.y) >= 3)!
  const at = (f: number) => ({ x: w.start.x + (w.end.x - w.start.x) * f, y: w.start.y + (w.end.y - w.start.y) * f })
  const before = (await openings(page)).length

  await page.getByTestId('tab-portas').click()
  await page.getByTestId('tool-door-blindex').click()
  const a = at(0.25)
  await clickWorld(page, a.x, a.y)
  await expect.poll(async () => (await openings(page)).length).toBe(before + 1)
  const door = (await openings(page)).at(-1)!
  expect(door.kind).toBe('door')
  expect(door.blindex).toBe('abrir')
  expect(door.finish.materialId).toBe('esquadria_blindex')
  await expect(page.getByTestId('opening-blindex')).toHaveValue('abrir')
  await page.waitForFunction((id) => !!window.__CASA_3D__!.getObject(`opening-${id}`), door.id)

  // Trocar para porta de correr no painel.
  await page.getByTestId('opening-blindex').selectOption('correr')
  await expect.poll(async () => (await openings(page)).find((o) => o.id === door.id)?.blindex).toBe('correr')

  // Abertura no meio: ligar na edição da porta (de correr e de abrir).
  await expect(page.getByTestId('opening-center')).toHaveAttribute('aria-checked', 'false')
  await page.getByTestId('opening-center').click()
  await expect.poll(async () => (await openings(page)).find((o) => o.id === door.id)?.centerOpening).toBe(true)
  await page.getByTestId('opening-blindex').selectOption('abrir')
  await expect(page.getByTestId('opening-center')).toHaveAttribute('aria-checked', 'true')
  await page.waitForFunction((id) => !!window.__CASA_3D__!.getObject(`opening-${id}`), door.id)
  // Porta fixa não tem abertura.
  await page.getByTestId('opening-blindex').selectOption('fixo')
  await expect(page.getByTestId('opening-center')).toHaveCount(0)
  await page.getByTestId('opening-blindex').selectOption('correr')

  await page.getByTestId('tab-janelas').click()
  await page.getByTestId('tool-window-blindex').click()
  const b = at(0.75)
  await clickWorld(page, b.x, b.y)
  await expect.poll(async () => (await openings(page)).length).toBe(before + 2)
  const win = (await openings(page)).at(-1)!
  expect(win.kind).toBe('window')
  expect(win.blindex).toBe('correr')

  // Desligar volta a ser uma janela comum de alumínio.
  await page.getByTestId('opening-blindex').selectOption('nao')
  await expect.poll(async () => (await openings(page)).find((o) => o.id === win.id)?.finish.materialId).toBe('esquadria_aluminio')
  expect((await openings(page)).find((o) => o.id === win.id)?.blindex).toBeUndefined()
  expect(errors).toEqual([])
})
