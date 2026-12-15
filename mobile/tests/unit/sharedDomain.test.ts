import { polygonArea } from '@shared/domain/geometry'
import { buildExportEnvelope, parseExport } from '@shared/domain/exchange'
import { createResidenceProject } from '@shared/domain/seed'
import { isProvisional } from '@shared/domain/schema'
import { getImageStore, getRepository } from '@/services/persistence'
import { buildExportFile, importProjectText } from '@/services/io/exchange'
import { roomByName, byName } from '../helpers/fixtures'

describe('Domínio compartilhado com a web (src/domain) no ambiente React Native', () => {
  it('mantém as medidas confirmadas da residência sem alterações', () => {
    const p = createResidenceProject()
    const sala = roomByName(p, 'Sala')!
    const cozinha = roomByName(p, 'Cozinha')!
    expect(polygonArea(sala.polygon)).toBeCloseTo(11.4, 6) // 3,00 × 3,80
    expect(polygonArea(cozinha.polygon)).toBeCloseTo(9.9, 6) // 3,00 × 3,30
    const mesa = byName(p, 'Mesa de jantar')!
    expect(mesa.width).toBe(1.3)
    expect(mesa.depth).toBe(0.8)
    expect(mesa.verification.pendingFields).toContain('height')
  })

  it('marca paredes e pé-direito como provisórios', () => {
    const p = createResidenceProject()
    expect(p.walls.every(isProvisional)).toBe(true)
    expect(p.floors[0].ceilingHeightConfirmation).not.toBe('confirmado')
  })

  it('usa os polyfills de structuredClone e identificadores únicos', () => {
    const a = createResidenceProject()
    const b = createResidenceProject()
    expect(a.id).not.toBe(b.id)
    expect(structuredClone({ x: 1 })).toEqual({ x: 1 })
  })
})

describe('Troca de arquivos *.casa.json entre web e mobile', () => {
  it('exporta com fotografias e importa como novo projeto, preservando o conteúdo', async () => {
    const p = createResidenceProject()
    const img = {
      id: 'img_a',
      type: 'referenceImage' as const,
      name: 'Sala vista da porta',
      roomId: p.rooms[1].id,
      mime: 'image/jpeg',
      size: 10,
      createdAt: p.createdAt,
      updatedAt: p.createdAt,
    }
    p.referenceImages = [img]
    await getImageStore().writeBase64('img_a', p.id, Buffer.from('jpeg-bytes').toString('base64'), 'image/jpeg')

    const file = await buildExportFile(p)
    expect(file.format).toBe('casa-studio-ai/project')
    expect(file.images).toHaveLength(1)
    expect(file.images[0].dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true)

    const imported = await importProjectText(JSON.stringify(file))
    expect(imported.id).not.toBe(p.id)
    expect(imported.items).toHaveLength(p.items.length)
    expect(imported.referenceImages[0].id).not.toBe('img_a')
    const data = await getImageStore().readBase64(imported.referenceImages[0].id)
    expect(Buffer.from(data!.base64, 'base64').toString()).toBe('jpeg-bytes')
    expect(await getRepository().load(imported.id)).not.toBeNull()
  })

  it('aceita um arquivo gerado pela aplicação web', async () => {
    const p = createResidenceProject()
    const webFile = buildExportEnvelope(p, [], 'Casa Studio AI 0.1.0 (Fase 1)')
    const imported = await importProjectText(JSON.stringify(webFile, null, 2))
    expect(imported.name).toBe(p.name)
  })

  it('rejeita arquivos inválidos com mensagem clara', async () => {
    await expect(importProjectText('{nao json')).rejects.toThrow(/JSON válido/)
    expect(() => parseExport(JSON.stringify({ format: 'outro' }))).toThrow(/exportação do Casa Studio AI/)
  })
})
