import { expect, test } from '@playwright/test'
import { clickWorld, openApp, project, setField } from './helpers'

test('define largura e comprimento de um cômodo desenhado; cômodos confirmados ficam travados', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByTestId('tab-ambientes').click()
  // Desenha um cômodo retangular de 1,00 × 1,00.
  await page.getByTestId('tool-room').click()
  for (const [x, y] of [[1.0, 1.0], [2.0, 1.0], [2.0, 2.0], [1.0, 2.0], [1.0, 1.0]] as const) {
    await clickWorld(page, x, y)
    // Cliques com mais de 400 ms de intervalo (senão o Konva entende como duplo clique, que fecha o desenho).
    await page.waitForTimeout(450)
  }
  await expect.poll(async () => (await project(page)).rooms.length).toBe(3)
  const drawn = await project(page)
  const novo = drawn.rooms[drawn.rooms.length - 1]
  await page.keyboard.press('Escape')
  await page.getByTestId('row-room').filter({ hasText: novo.name }).click()

  // Sala (medidas confirmadas): campos desativados.
  await page.getByTestId('row-room').filter({ hasText: 'Sala' }).click()
  await expect(page.getByTestId('room-width')).toBeDisabled()
  await expect(page.getByTestId('room-size-help')).toContainText('Medidas confirmadas')

  await page.getByTestId('row-room').filter({ hasText: novo.name }).click()
  await setField(page, 'room-width', '1,6')
  await expect(page.getByTestId('room-size-walls')).toBeVisible()
  await setField(page, 'room-depth', '0,8')
  await expect
    .poll(async () => {
      const r = (await project(page)).rooms.find((x) => x.id === novo.id)!
      const xs = r.polygon.map((q) => q.x)
      const ys = r.polygon.map((q) => q.y)
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map((v) => Math.round(v * 1000) / 1000)
    })
    .toEqual([1.6, 0.8])
  await expect(page.getByTestId('row-room').filter({ hasText: novo.name })).toContainText('1,60 m × 0,80 m')
  expect(errors).toEqual([])
})
