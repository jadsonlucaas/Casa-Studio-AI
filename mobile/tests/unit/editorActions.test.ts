import { deleteEntity, duplicateEntity, rotateItem, toggleLock } from '@/features/editor/selectionActions'
import { finishRoom, handleToolTap } from '@/features/editor/useDraftTools'
import { addCatalogItem } from '@/features/library/addItem'
import { getCatalogEntry } from '@shared/domain/catalog'
import { emptyProject } from '@shared/domain/factory'
import { polygonArea } from '@shared/domain/geometry'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { byName, loadResidence } from '../helpers/fixtures'

const project = () => useProjectStore.getState().project!

describe('ações de edição', () => {
  it('respeita o bloqueio individual', () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    toggleLock({ type: 'item', id: mesa.id })
    deleteEntity({ type: 'item', id: mesa.id })
    expect(project().items.some((i) => i.id === mesa.id)).toBe(true)
    expect(useUIStore.getState().toasts.at(-1)?.text).toMatch(/bloqueado/i)
  })

  it('respeita o bloqueio da estrutura', () => {
    loadResidence()
    useProjectStore.getState().apply((x) => ({ ...x, settings: { ...x.settings, structureLocked: true } }))
    const w = project().walls[0]
    deleteEntity({ type: 'wall', id: w.id })
    expect(project().walls.some((x) => x.id === w.id)).toBe(true)
  })

  it('exclui parede junto com suas aberturas e permite desfazer', () => {
    loadResidence()
    const o = project().openings[0]
    deleteEntity({ type: 'wall', id: o.wallId })
    expect(project().openings.some((x) => x.id === o.id)).toBe(false)
    useProjectStore.getState().undo()
    expect(project().openings.some((x) => x.id === o.id)).toBe(true)
  })

  it('duplica e gira itens', () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    const created = duplicateEntity({ type: 'item', id: mesa.id })!
    const copy = project().items.find((i) => i.id === created.id)!
    expect(copy.status).toBe('planejado')
    expect(copy.width).toBe(1.3)
    rotateItem(copy.id, 90)
    expect(project().items.find((i) => i.id === copy.id)!.rotation).toBe(90)
  })

  it('adiciona da biblioteca somente quando solicitado', () => {
    const p = loadResidence()
    const n = p.items.length
    const it = addCatalogItem(getCatalogEntry('poltrona')!)!
    expect(project().items).toHaveLength(n + 1)
    expect(useUIStore.getState().selection).toEqual({ type: 'item', id: it.id })
    expect(it.status).toBe('planejado')
  })
})

describe('ferramentas de desenho por toque', () => {
  beforeEach(() => {
    const p = emptyProject('Teste')
    p.settings.snap = false
    useProjectStore.getState().load(p)
  })

  it('desenha paredes encadeadas', () => {
    useUIStore.getState().setTool('wall')
    handleToolTap({ x: 0, y: 0 }, 0.1)
    handleToolTap({ x: 3, y: 0 }, 0.1)
    handleToolTap({ x: 3, y: 2 }, 0.1)
    expect(project().walls).toHaveLength(2)
    expect(project().walls[1].start).toEqual({ x: 3, y: 0 })
    expect(project().walls[0].status).toBe('planejado')
  })

  it('fecha um ambiente ao tocar no primeiro ponto', () => {
    useUIStore.getState().setTool('room')
    for (const pt of [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
      { x: 0.02, y: 0.01 },
    ])
      handleToolTap(pt, 0.1)
    expect(project().rooms).toHaveLength(1)
    expect(polygonArea(project().rooms[0].polygon)).toBeCloseTo(4)
    expect(useUIStore.getState().tool).toBe('select')
  })

  it('não fecha ambiente com menos de três pontos', () => {
    useUIStore.getState().setTool('room')
    handleToolTap({ x: 0, y: 0 }, 0.1)
    expect(finishRoom()).toBe(false)
  })

  it('cria medição com dois toques', () => {
    useUIStore.getState().setTool('measure')
    handleToolTap({ x: 0, y: 0 }, 0.1)
    handleToolTap({ x: 0, y: 2.5 }, 0.1)
    expect(project().measurements).toHaveLength(1)
    expect(useUIStore.getState().selection?.type).toBe('measurement')
  })
})
