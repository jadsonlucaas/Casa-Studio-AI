import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CasaDB, getImage, loadProject, putImage, saveProject, setDatabase, listProjects } from '../../src/persistence/db'
import { buildExport, importProjectFromText, parseExport } from '../../src/persistence/io'
import { createResidenceProject } from '../../src/domain/seed'
import { useProjectStore } from '../../src/store/projectStore'
import { updateItem } from '../../src/domain/operations'
import { addReferenceImage } from '../../src/domain/operations'

let n = 0
beforeEach(() => {
  setDatabase(new CasaDB(`test-db-${n++}`))
})

describe('Persistência local (IndexedDB)', () => {
  it('salva e recupera o projeto idêntico', async () => {
    const p = createResidenceProject()
    await saveProject(p)
    const loaded = await loadProject(p.id)
    expect(loaded).toEqual(p)
    expect((await listProjects())[0].name).toBe(p.name)
  })
})

describe('Exportação e importação JSON', () => {
  it('exporta e reimporta preservando o conteúdo (round-trip) com fotografia', async () => {
    let p = createResidenceProject()
    const img = { id: 'img_1', type: 'referenceImage' as const, name: 'Sala - frente', roomId: p.rooms[1].id, mime: 'image/png', size: 4, createdAt: p.createdAt, updatedAt: p.createdAt }
    p = addReferenceImage(p, img)
    await putImage('img_1', p.id, new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }))
    await saveProject(p)

    const file = await buildExport(p)
    const text = JSON.stringify(file)
    const parsed = parseExport(text)
    expect(parsed.project).toEqual(p)
    expect(parsed.images).toHaveLength(1)

    const imported = await importProjectFromText(text)
    expect(imported.id).not.toBe(p.id)
    const { id: _a, updatedAt: _b, referenceImages: ri1, ...rest1 } = imported
    const { id: _c, updatedAt: _d, referenceImages: ri2, ...rest2 } = p
    expect(rest1).toEqual(rest2)
    expect(ri1).toHaveLength(1)
    expect(ri1[0].name).toBe('Sala - frente')
    const blob = await getImage(ri1[0].id)
    expect(blob).not.toBeNull()
    expect(Array.from(new Uint8Array(await blob!.arrayBuffer()))).toEqual([1, 2, 3, 4])
    expect(await loadProject(imported.id)).toEqual(imported)
  })

  it('rejeita JSON corrompido', () => {
    expect(() => parseExport('{nao json')).toThrow(/JSON válido/)
    expect(() => parseExport(JSON.stringify({ format: 'outro' }))).toThrow(/exportação do Casa Studio AI/)
  })
})

describe('Histórico (desfazer/refazer)', () => {
  it('desfaz e refaz alterações na ordem correta', () => {
    const p = createResidenceProject()
    const st = useProjectStore.getState()
    st.load(p)
    const id = p.items[0].id
    st.apply((x) => updateItem(x, id, { width: 2 }))
    st.apply((x) => updateItem(x, id, { width: 3 }))
    const w = () => useProjectStore.getState().project!.items[0].width
    expect(w()).toBe(3)
    useProjectStore.getState().undo()
    expect(w()).toBe(2)
    useProjectStore.getState().undo()
    expect(w()).toBe(p.items[0].width)
    useProjectStore.getState().redo()
    expect(w()).toBe(2)
    // nova ação descarta o futuro
    useProjectStore.getState().apply((x) => updateItem(x, id, { width: 5 }))
    expect(useProjectStore.getState().canRedo()).toBe(false)
  })

  it('gesto contínuo gera um único passo de histórico', () => {
    const p = createResidenceProject()
    const st = useProjectStore.getState()
    st.load(p)
    const id = p.items[0].id
    st.checkpoint()
    for (let i = 1; i <= 10; i++) useProjectStore.getState().apply((x) => updateItem(x, id, { position: { x: i / 10, y: 1 } }), { record: false })
    expect(useProjectStore.getState().past).toHaveLength(1)
    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project!.items[0].position).toEqual(p.items[0].position)
  })
})
