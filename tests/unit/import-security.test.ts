/**
 * T23 — importação de arquivos inválidos ou maliciosos: rejeição controlada, sem gravar nada.
 */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CasaDB, listProjects, setDatabase } from '../../src/persistence/db'
import { importProjectFromText } from '../../src/persistence/io'
import { buildExportEnvelope, IMPORT_LIMITS, parseExport } from '../../src/domain/exchange'
import { createResidenceProject } from '../../src/domain/seed'
import { addReferenceImage } from '../../src/domain/operations'
import { ProjectValidationError } from '../../src/domain/migrations'

let n = 0
beforeEach(() => setDatabase(new CasaDB(`import-sec-${n++}`)))

const valid = () => buildExportEnvelope(createResidenceProject(), [], 'teste')
const asText = (o: unknown) => JSON.stringify(o)

async function rejects(text: string, re: RegExp) {
  await expect(importProjectFromText(text)).rejects.toBeInstanceOf(ProjectValidationError)
  await expect(importProjectFromText(text)).rejects.toThrow(re)
  expect(await listProjects()).toHaveLength(0)
}

describe('T23: importação de arquivo inválido', () => {
  it('JSON quebrado, formato desconhecido e projeto sem campos obrigatórios', async () => {
    await rejects('{ isto não é json', /JSON válido/)
    await rejects(asText({ format: 'outro-app', project: {} }), /não é uma exportação/)
    await rejects(asText({ ...valid(), project: { id: 'x' } }), /formato de projeto|migração/)
  })

  it('referências quebradas (abertura apontando para parede inexistente)', async () => {
    const f = valid()
    const p = f.project as ReturnType<typeof createResidenceProject>
    p.openings[0] = { ...p.openings[0], wallId: 'parede_que_nao_existe' }
    await rejects(asText(f), /referências inválidas/)
  })

  it('números absurdos e quantidades excessivas', async () => {
    const f = valid()
    const p = f.project as ReturnType<typeof createResidenceProject>
    p.items[0] = { ...p.items[0], width: 1e9 }
    await rejects(asText(f), /fora dos limites/)
    const g = valid()
    const q = g.project as ReturnType<typeof createResidenceProject>
    q.walls[0] = { ...q.walls[0], start: { x: 1e12, y: 0 } }
    await rejects(asText(g), /fora dos limites/)
  })

  it('fotografia em formato ativo (SVG) ou não-imagem é recusada', async () => {
    let p = createResidenceProject()
    p = addReferenceImage(p, { id: 'img_x', type: 'referenceImage', name: 'x', roomId: null, mime: 'image/svg+xml', size: 10, createdAt: p.createdAt, updatedAt: p.createdAt })
    const svg = buildExportEnvelope(p, [{ id: 'img_x', dataUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+' }], 't')
    await rejects(asText(svg), /formato não aceito/)
    const html = buildExportEnvelope(p, [{ id: 'img_x', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' }], 't')
    await rejects(asText(html), /formato não aceito/)
  })

  it('fotografia acima de 25 MB é recusada', () => {
    let p = createResidenceProject()
    p = addReferenceImage(p, { id: 'img_g', type: 'referenceImage', name: 'g', roomId: null, mime: 'image/png', size: 1, createdAt: p.createdAt, updatedAt: p.createdAt })
    const big = 'A'.repeat(Math.ceil((IMPORT_LIMITS.maxImageBytes * 4) / 3) + 8)
    const f = buildExportEnvelope(p, [{ id: 'img_g', dataUrl: `data:image/png;base64,${big}` }], 't')
    expect(() => parseExport(asText(f))).toThrow(/25 MB/)
  })

  it('chaves de "prototype pollution" são descartadas pela validação', () => {
    const text = asText(valid()).replace('"settings":{', '"settings":{"__proto__":{"poluido":true},')
    const { project } = parseExport(text)
    expect(({} as Record<string, unknown>).poluido).toBeUndefined()
    expect((project.settings as Record<string, unknown>).poluido).toBeUndefined()
  })

  it('arquivo válido continua sendo importado (sem regressão)', async () => {
    const p = await importProjectFromText(asText(valid()))
    expect((await listProjects()).map((x) => x.id)).toEqual([p.id])
  })
})
