import { expect, test } from '@playwright/test'
import { clickWorld, openApp, project } from './helpers'

test('botão "Alinhar casa" endireita e encaixa a parede desenhada, e Desfazer volta', async ({ page }) => {
  const errors = await openApp(page)
  const before = await project(page)
  await page.getByTestId('tab-paredes').click()
  // Desenha sem encaixe, dentro da sala, uma parede torta que quase encosta na parede lateral direita.
  await page.getByTestId('toggle-snap').click()
  await page.getByTestId('tool-wall').click()
  await clickWorld(page, 0.5, 5.0)
  await clickWorld(page, 2.9, 5.08)
  await page.keyboard.press('Enter')
  const drawn = await project(page)
  expect(drawn.walls.length).toBe(before.walls.length + 1)
  const nova = drawn.walls[drawn.walls.length - 1]
  expect(Math.abs(nova.start.y - nova.end.y)).toBeGreaterThan(0.03)

  await page.getByTestId('align-house-btn').click()
  await expect(page.getByText(/1 parede alinhada/)).toBeVisible()
  const aligned = await project(page)
  const w = aligned.walls.find((x) => x.id === nova.id)!
  // Reta (mesma altura nas duas pontas) e encostada na face interna da parede lateral direita (x = 3,00).
  expect(w.start.y).toBe(w.end.y)
  expect(Math.abs(w.start.y - (nova.start.y + nova.end.y) / 2)).toBeLessThan(0.002)
  expect(w.end.x).toBe(3)
  expect(w.start.x).toBeCloseTo(nova.start.x, 2)
  // Paredes da casa intactas.
  for (const orig of before.walls) expect(aligned.walls.find((x) => x.id === orig.id)).toEqual(orig)

  // Segunda vez, pelo botão geral da barra de baixo: nada a fazer.
  await page.getByTestId('align-house-all').click()
  await expect(page.getByText(/já está alinhada/)).toBeVisible()

  await page.getByTestId('btn-undo').click()
  const undone = await project(page)
  expect(undone.walls.find((x) => x.id === nova.id)).toEqual(nova)
  expect(errors).toEqual([])
})
