/**
 * Testes de aceitação da Fase 1 (seção 28 da especificação).
 * Cada teste roda em um contexto novo (IndexedDB vazio → projeto inicial cadastrado).
 */
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PNG, clickWorld, dragWorld, item, obj3d, openApp, project, setField } from './helpers'

test.describe('Fase 1 — critérios de aceitação', () => {
  test('abre a aplicação e exibe sala e cozinha com as medidas confirmadas', async ({ page }) => {
    const errors = await openApp(page)
    await expect(page.getByTestId('project-name')).toContainText('Minha Residência — Jadson')
    const p = await project(page)
    expect(p.rooms.map((r) => r.name).sort()).toEqual(['Cozinha', 'Sala'])
    const area = (poly: { x: number; y: number }[]) => Math.abs(poly.reduce((s, a, i) => s + a.x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * a.y, 0)) / 2
    expect(area(p.rooms.find((r) => r.name === 'Sala')!.polygon)).toBeCloseTo(11.4, 6)
    expect(area(p.rooms.find((r) => r.name === 'Cozinha')!.polygon)).toBeCloseTo(9.9, 6)
    await expect(page.getByTestId('statusbar')).toContainText('21,30 m²')
    // 3D gerado a partir dos dados: 7 paredes, 2 pisos
    expect(await page.evaluate(() => window.__CASA_3D__!.count('wall-'))).toBe(7)
    expect(await page.evaluate(() => window.__CASA_3D__!.count('room-'))).toBe(2)
    expect(errors).toEqual([])
  })

  test('alterna entre 2D, 3D e visualização dividida', async ({ page }) => {
    await openApp(page)
    await page.getByTestId('view-2d').click()
    await expect(page.getByTestId('editor-2d')).toBeVisible()
    await expect(page.getByTestId('viewer-3d')).toHaveCount(0)
    await page.getByTestId('view-3d').click()
    await expect(page.getByTestId('viewer-3d')).toBeVisible()
    await expect(page.getByTestId('editor-2d')).toHaveCount(0)
    await page.getByTestId('view-split').click()
    await expect(page.getByTestId('editor-2d')).toBeVisible()
    await expect(page.getByTestId('viewer-3d')).toBeVisible()
    // presets de câmera e ocultação
    for (const c of ['superior', 'isometrica', 'interna', 'perspectiva']) await page.getByTestId(`cam-${c}`).click()
    await page.getByTestId('toggle-ceiling-3d').click()
    expect(await page.evaluate(() => window.__CASA_3D__!.count('ceiling-'))).toBe(2)
    await page.getByTestId('toggle-walls-3d').click()
    await page.getByTestId('toggle-walls-3d').click()
  })

  test('seleciona, arrasta, redimensiona e rotaciona um móvel com sincronização 2D→3D', async ({ page }) => {
    await openApp(page)
    const mesa = await item(page, 'Mesa de jantar')
    await clickWorld(page, mesa.position.x, mesa.position.y)
    await expect(page.getByTestId('prop-name')).toHaveValue('Mesa de jantar')

    // Arrastar 0,40 m para a esquerda
    await dragWorld(page, mesa.position, { x: mesa.position.x - 0.4, y: mesa.position.y })
    const moved = await item(page, 'Mesa de jantar')
    expect(moved.position.x).toBeCloseTo(mesa.position.x - 0.4, 1)
    let o = await obj3d(page, `item-${mesa.id}`)
    expect(o!.x).toBeCloseTo(moved.position.x, 6)
    expect(o!.z).toBeCloseTo(moved.position.y, 6)

    // Alterar dimensões pelo painel (precisão dimensional)
    await setField(page, 'prop-width', '1,50')
    await setField(page, 'prop-depth', '0,90')
    const resized = await item(page, 'Mesa de jantar')
    expect(resized.width).toBe(1.5)
    expect(resized.depth).toBe(0.9)
    o = await obj3d(page, `item-${mesa.id}`)
    expect(o!.size[0]).toBeCloseTo(1.5, 1)

    // Rotacionar (atalho R)
    await page.keyboard.press('r')
    const rotated = await item(page, 'Mesa de jantar')
    expect(rotated.rotation).toBe(90)
    o = await obj3d(page, `item-${mesa.id}`)
    expect(o!.rotY).toBeCloseTo(-Math.PI / 2, 6)
    // Após girar 90°, a largura passa a ocupar o eixo Y no 3D (Z)
    expect(o!.size[2]).toBeCloseTo(1.5, 1)
  })

  test('adiciona e exclui um objeto da biblioteca', async ({ page }) => {
    await openApp(page)
    const before = (await project(page)).items.length
    await page.getByTestId('lib-mesa_centro').click()
    let p = await project(page)
    expect(p.items.length).toBe(before + 1)
    const added = p.items[p.items.length - 1]
    expect(added.status).toBe('planejado')
    await expect.poll(() => obj3d(page, `item-${added.id}`)).not.toBeNull()
    // excluir pelo teclado (item recém-adicionado fica selecionado)
    await page.keyboard.press('Delete')
    p = await project(page)
    expect(p.items.length).toBe(before)
    // adicionar outro e excluir pelo botão do painel
    await page.getByTestId('lib-poltrona').click()
    expect((await project(page)).items.length).toBe(before + 1)
    await page.getByTestId('prop-delete').click()
    p = await project(page)
    expect(p.items.length).toBe(before)
    await expect.poll(() => obj3d(page, `item-${added.id}`)).toBeNull()
  })

  test('altera cor e material', async ({ page }) => {
    await openApp(page)
    const est = await item(page, 'Estante vertical amadeirada')
    await clickWorld(page, est.position.x, est.position.y + 0.25)
    await expect(page.getByTestId('prop-name')).toHaveValue('Estante vertical amadeirada')
    await page.getByTestId('item-color').fill('#ff0000')
    await expect.poll(async () => (await item(page, 'Estante vertical amadeirada')).finish.color).toBe('#ff0000')
    await page.getByTestId('item-material').selectOption('movel_mdf')
    await expect.poll(async () => (await item(page, 'Estante vertical amadeirada')).finish.materialId).toBe('movel_mdf')
    // material do piso do ambiente
    await page.getByTestId('tab-ambientes').click()
    await page.getByTestId('row-room').filter({ hasText: 'Sala' }).click()
    await page.getByTestId('floor-material').selectOption('piso_madeira')
    const p = await project(page)
    expect((p.rooms.find((r) => r.name === 'Sala') as unknown as { floorFinish: { materialId: string } }).floorFinish.materialId).toBe('piso_madeira')
  })

  test('mede distâncias e exibe cotas', async ({ page }) => {
    await openApp(page)
    await page.getByTestId('tool-measure').click()
    await clickWorld(page, 0.5, 5.0)
    await clickWorld(page, 2.5, 5.0)
    await expect(page.getByTestId('toast-sucesso').filter({ hasText: 'Distância medida: 2,00 m' })).toBeVisible()
    const p = await project(page)
    expect(p.measurements).toHaveLength(1)
    const m = p.measurements[0]
    expect(Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y)).toBeCloseTo(2, 6)
    // Cotas dinâmicas: distâncias do móvel até as paredes
    await page.keyboard.press('v')
    const mesa = await item(page, 'Mesa de jantar')
    await clickWorld(page, mesa.position.x, mesa.position.y)
    const tech = page.getByTestId('item-tech')
    await expect(tech).toContainText('Até a parede (esquerda)')
    // mesa 1,30 centrada em x=1,90 → borda esquerda em 1,25 → 1,25 m até a face interna
    await expect(tech).toContainText('1,25 m')
    // unidade configurável
    await page.getByTestId('unit-select').selectOption('cm')
    await expect(tech).toContainText('125,0 cm')
  })

  test('altera dimensões e configuração do sofá (L, lado da chaise, retrátil)', async ({ page }) => {
    await openApp(page)
    const sofa = await item(page, 'Sofá em L (simulação planejada)')
    expect(sofa.status).toBe('planejado')
    await clickWorld(page, sofa.position.x - 0.4, sofa.position.y - 0.5)
    await expect(page.getByTestId('prop-name')).toHaveValue('Sofá em L (simulação planejada)')
    await setField(page, 'prop-width', '2,00')
    await setField(page, 'sofa-chaise', '1,60')
    await page.getByTestId('sofa-side').selectOption('esquerda')
    let s = await item(page, 'Sofá em L (simulação planejada)')
    expect(s.width).toBe(2)
    expect(s.sofa!.chaiseLength).toBe(1.6)
    expect(s.sofa!.chaiseSide).toBe('esquerda')
    let o = await obj3d(page, `item-${s.id}`)
    expect(o!.size[2]).toBeCloseTo(2.0, 1) // girado 270°: largura no eixo Z
    // alternar para retrátil e abrir
    await page.getByTestId('sofa-type').selectOption('retratil')
    await page.getByTestId('sofa-state-aberto').click()
    s = await item(page, 'Sofá em L (simulação planejada)')
    expect(s.sofa!.sofaType).toBe('retratil')
    expect(s.sofa!.retractState).toBe('aberto')
    o = await obj3d(page, `item-${s.id}`)
    expect(o!.size[0]).toBeCloseTo(s.sofa!.openDepth, 1)
    await page.getByTestId('sofa-state-fechado').click()
    o = await obj3d(page, `item-${s.id}`)
    expect(o!.size[0]).toBeCloseTo(s.sofa!.closedDepth, 1)
    // comparação com outro modelo
    await page.getByTestId('sofa-compare').click()
    expect((await project(page)).items.some((i) => i.name.includes('(comparação)'))).toBe(true)
  })

  test('reorganiza a mesa de jantar e os móveis da cozinha', async ({ page }) => {
    await openApp(page)
    const mesa = await item(page, 'Mesa de jantar')
    await clickWorld(page, mesa.position.x, mesa.position.y)
    await setField(page, 'prop-x', '1,50')
    await setField(page, 'prop-y', '5,00')
    const m2 = await item(page, 'Mesa de jantar')
    expect(m2.position).toEqual({ x: 1.5, y: 5 })
    expect(m2.width).toBe(1.3) // medidas confirmadas preservadas
    expect(m2.depth).toBe(0.8)
    // Geladeira: arrastar para outra posição na cozinha
    const gel = await item(page, 'Geladeira Brastemp (inox)')
    await clickWorld(page, gel.position.x, gel.position.y)
    await dragWorld(page, gel.position, { x: gel.position.x, y: gel.position.y - 1.2 })
    const g2 = await item(page, 'Geladeira Brastemp (inox)')
    expect(g2.position.y).toBeLessThan(gel.position.y - 1.0)
    const o = await obj3d(page, `item-${gel.id}`)
    expect(o!.z).toBeCloseTo(g2.position.y, 6)
    // Paredes da cozinha permanecem inalteradas
    const before = (await project(page)).walls.map((w) => [w.start, w.end])
    expect(before).toHaveLength(7)
  })

  test('arrastar um móvel no 3D atualiza o 2D (3D→2D)', async ({ page }) => {
    await openApp(page)
    await page.getByTestId('view-3d').click()
    await page.getByTestId('cam-superior').click()
    const mesa = await item(page, 'Mesa de jantar')
    const canvas = page.getByTestId('viewer-3d').locator('canvas')
    const box = (await canvas.boundingBox())!
    // projeta a posição da mesa na tela usando a câmera atual
    const screen = await page.evaluate(
      ([x, z]) => (window as unknown as { __CASA_3D_PROJECT__: (x: number, y: number, z: number) => { x: number; y: number } }).__CASA_3D_PROJECT__(x, 0.76, z),
      [mesa.position.x, mesa.position.y],
    )
    const sx = box.x + screen.x
    const sy = box.y + screen.y
    await page.mouse.click(sx, sy) // seleciona
    await expect.poll(() => page.evaluate(() => (window.__CASA__!.selection() as { id: string }[]).map((s) => s.id))).toContain(mesa.id)
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(sx + i * 4, sy)
    await page.mouse.up()
    const after = await item(page, 'Mesa de jantar')
    expect(after.position.x).toBeGreaterThan(mesa.position.x + 0.05)
    await page.getByTestId('view-2d').click()
    const shown = Number((await page.getByTestId('prop-x').inputValue()).replace(',', '.'))
    expect(shown).toBeCloseTo(after.position.x, 3)
  })

  test('bloqueia as paredes contra alterações', async ({ page }) => {
    await openApp(page)
    await page.getByTestId('toggle-structure-lock').click()
    expect((await project(page)).settings.structureLocked).toBe(true)
    await page.getByTestId('tab-paredes').click()
    await page.getByTestId('row-wall').first().click()
    await expect(page.getByTestId('wall-length')).toBeDisabled()
    const before = (await project(page)).walls.length
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('toast-info').filter({ hasText: 'estrutura está bloqueada' })).toBeVisible()
    expect((await project(page)).walls.length).toBe(before)
    // desbloqueia e edita comprimento com precisão
    await page.getByTestId('toggle-structure-lock').click()
    await setField(page, 'wall-thickness', '0,20')
    const w = (await project(page)).walls[0] as unknown as { thickness: number }
    expect(w.thickness).toBe(0.2)
  })

  test('importa fotografias, associa ao ambiente e mantém após reabrir', async ({ page, context }) => {
    await openApp(page)
    await page.getByTestId('tab-fotos').click()
    await page.getByTestId('photo-input').setInputFiles([{ name: 'sala-frente.png', mimeType: 'image/png', buffer: PNG }])
    await expect(page.getByTestId('photo-card')).toHaveCount(1)
    const sala = (await project(page)).rooms.find((r) => r.name === 'Sala')!
    await page.getByTestId('photo-room').selectOption(sala.id)
    await page.getByTestId('photo-name').fill('Sala — vista da porta')
    await page.getByTestId('photo-name').press('Enter')
    await page.getByTestId('photo-compare').click()
    await expect(page.getByTestId('photo-panel')).toBeVisible()
    await expect(page.getByTestId('photo-panel').locator('img')).toBeVisible()
    await page.getByTestId('btn-save').click()
    await page.close()
    const page2 = await context.newPage()
    await openApp(page2)
    const p = await project(page2)
    expect(p.referenceImages).toHaveLength(1)
    expect(p.referenceImages[0].name).toBe('Sala — vista da porta')
    expect(p.referenceImages[0].roomId).toBe(sala.id)
  })

  test('desfaz e refaz alterações', async ({ page }) => {
    await openApp(page)
    const mesa = await item(page, 'Mesa de jantar')
    await clickWorld(page, mesa.position.x, mesa.position.y)
    await setField(page, 'prop-width', '1,10')
    expect((await item(page, 'Mesa de jantar')).width).toBe(1.1)
    await page.getByTestId('btn-undo').click()
    expect((await item(page, 'Mesa de jantar')).width).toBe(1.3)
    await page.getByTestId('btn-redo').click()
    expect((await item(page, 'Mesa de jantar')).width).toBe(1.1)
    await page.keyboard.press('Control+z')
    expect((await item(page, 'Mesa de jantar')).width).toBe(1.3)
    await page.keyboard.press('Control+y')
    expect((await item(page, 'Mesa de jantar')).width).toBe(1.1)
  })

  test('salva, fecha, reabre e recupera as alterações', async ({ page, context }) => {
    await openApp(page)
    const mesa = await item(page, 'Mesa de jantar')
    await clickWorld(page, mesa.position.x, mesa.position.y)
    await setField(page, 'prop-x', '1,60')
    await page.keyboard.press('Control+s')
    await expect(page.getByTestId('save-status')).toContainText('Salvo')
    await page.close()
    const page2 = await context.newPage()
    await openApp(page2)
    expect((await item(page2, 'Mesa de jantar')).position.x).toBe(1.6)
  })

  test('salvamento automático sem clicar em salvar', async ({ page, context }) => {
    await openApp(page)
    await page.getByTestId('lib-poltrona').click()
    await expect(page.getByTestId('save-status')).toContainText('Salvo', { timeout: 5000 })
    const n = (await project(page)).items.length
    await page.close()
    const page2 = await context.newPage()
    await openApp(page2)
    expect((await project(page2)).items.length).toBe(n)
  })

  test('exporta o projeto e importa novamente o arquivo exportado (integridade)', async ({ page }) => {
    await openApp(page)
    await page.getByTestId('tab-fotos').click()
    await page.getByTestId('photo-input').setInputFiles([{ name: 'cozinha.png', mimeType: 'image/png', buffer: PNG }])
    await expect(page.getByTestId('photo-card')).toHaveCount(1)
    const original = await project(page)
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export').click()])
    expect(download.suggestedFilename()).toBe('minha-residencia-jadson.casa.json')
    const path = await download.path()
    const text = await readFile(path, 'utf8')
    const json = JSON.parse(text)
    expect(json.format).toBe('casa-studio-ai/project')
    expect(json.schemaVersion).toBe(1)
    expect(json.project.items).toHaveLength(original.items.length)
    expect(json.images).toHaveLength(1)
    expect(json.images[0].dataUrl.startsWith('data:image/png;base64,')).toBe(true)

    await page.getByTestId('import-input').setInputFiles({ name: 'backup.casa.json', mimeType: 'application/json', buffer: Buffer.from(text) })
    await expect(page.getByTestId('toast-sucesso').filter({ hasText: 'importado com sucesso' })).toBeVisible()
    const imported = await project(page)
    expect(imported.id).not.toBe(original.id)
    expect(imported.items).toEqual(original.items)
    expect(imported.walls).toEqual(original.walls)
    expect(imported.rooms).toEqual(original.rooms)
    expect(imported.referenceImages).toHaveLength(1)
    // fotografia importada pode ser exibida
    await page.getByTestId('tab-fotos').click()
    await expect(page.getByTestId('photo-card').locator('img')).toBeVisible()
  })

  test('rejeita arquivo de importação inválido com mensagem clara', async ({ page }) => {
    await openApp(page)
    const before = (await project(page)).id
    await page.getByTestId('import-input').setInputFiles({ name: 'ruim.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"x"}') })
    await expect(page.getByTestId('toast-erro')).toContainText('não é uma exportação do Casa Studio AI')
    expect((await project(page)).id).toBe(before)
  })

  test('gerencia projetos: alternativa de layout não altera o original; duplicar; excluir com confirmação', async ({ page }) => {
    await openApp(page)
    const original = await project(page)
    await page.getByTestId('btn-alternative').click()
    await expect.poll(async () => (await project(page)).id).not.toBe(original.id)
    const alt = await project(page)
    expect(alt.id).not.toBe(original.id)
    const mesa = alt.items.find((i) => i.name === 'Mesa de jantar')!
    await clickWorld(page, mesa.position.x, mesa.position.y)
    await setField(page, 'prop-x', '1,20')
    await page.getByTestId('btn-open').click()
    await expect(page.getByTestId('project-row')).toHaveCount(2)
    await page.getByTestId('project-row').filter({ hasText: 'Minha Residência — Jadson' }).filter({ hasNotText: 'Alternativa' }).getByTestId('project-open').click()
    const back = await project(page)
    if (back.id !== original.id) {
      // Diagnóstico: o que está gravado no IndexedDB quando o projeto aberto não é o original.
      const rows = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const req = indexedDB.open('casa-studio-ai')
            req.onsuccess = () => {
              const tx = req.result.transaction(['projects', 'syncMeta', 'prefs'], 'readonly')
              const out: Record<string, unknown> = {}
              let n = 0
              for (const s of ['projects', 'syncMeta', 'prefs']) {
                const r = tx.objectStore(s).getAll()
                r.onsuccess = () => {
                  out[s] = (r.result as { id?: string; key?: string; name?: string; data?: { layout?: unknown } }[]).map((x) =>
                    s === 'projects' ? { id: x.id, name: x.name, layout: x.data?.layout } : x,
                  )
                  if (++n === 3) resolve(out)
                }
              }
            }
          }),
      )
      console.log('DIAGNOSTICO', JSON.stringify({ original: original.id, alt: alt.id, back: back.id, rows }))
    }
    expect(back.id).toBe(original.id)
    expect(back.items.find((i) => i.name === 'Mesa de jantar')!.position.x).toBe(mesa.position.x)
    // duplicar e excluir
    await page.getByTestId('btn-open').click()
    await page.getByTestId('project-row').first().getByTestId('project-duplicate').click()
    await expect(page.getByTestId('project-row')).toHaveCount(3)
    await page.getByTestId('project-row').filter({ hasText: '(cópia)' }).getByTestId('project-delete').click()
    await expect(page.getByTestId('confirm-dialog')).toBeVisible()
    await page.getByTestId('confirm-ok').click()
    await expect(page.getByTestId('project-row')).toHaveCount(2)
  })

  test('desenha parede, insere porta e janela', async ({ page }) => {
    await openApp(page)
    await page.getByTestId('view-2d').click()
    const n = (await project(page)).walls.length
    await page.keyboard.press('w')
    await clickWorld(page, 4, 0)
    await clickWorld(page, 7, 0)
    await page.keyboard.press('Escape')
    let p = await project(page)
    expect(p.walls.length).toBe(n + 1)
    const w = p.walls[p.walls.length - 1]
    expect(Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y)).toBeCloseTo(3, 6)
    await page.keyboard.press('Escape')
    await page.getByTestId('palette-door').click()
    await clickWorld(page, 5, 0)
    await page.getByTestId('palette-window').click()
    await clickWorld(page, 6.3, 0)
    p = await project(page)
    expect((p as unknown as { openings: { wallId: string }[] }).openings.filter((o) => o.wallId === w.id)).toHaveLength(2)
  })
})
