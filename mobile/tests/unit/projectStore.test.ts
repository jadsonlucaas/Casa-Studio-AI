import { updateItem } from '@shared/domain/operations'
import { getRepository } from '@/services/persistence'
import { flushPendingSave, HISTORY_LIMIT, startAutosave, useProjectStore } from '@/stores/projectStore'
import { loadResidence } from '../helpers/fixtures'

describe('projectStore (fonte única + histórico)', () => {
  it('desfaz e refaz alterações', () => {
    const p = loadResidence()
    const it = p.items[0]
    useProjectStore.getState().apply((x) => updateItem(x, it.id, { width: 2 }))
    expect(useProjectStore.getState().project!.items[0].width).toBe(2)
    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project!.items[0].width).toBe(it.width)
    useProjectStore.getState().redo()
    expect(useProjectStore.getState().project!.items[0].width).toBe(2)
  })

  it('conta um arraste contínuo como um único passo', () => {
    const p = loadResidence()
    const it = p.items[0]
    const st = useProjectStore.getState()
    st.checkpoint()
    for (let i = 1; i <= 10; i++)
      useProjectStore.getState().apply((x) => updateItem(x, it.id, { position: { x: i, y: i } }), { record: false })
    expect(useProjectStore.getState().past).toHaveLength(1)
    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project!.items[0].position).toEqual(it.position)
  })

  it('limita o histórico', () => {
    const p = loadResidence()
    for (let i = 0; i < HISTORY_LIMIT + 20; i++)
      useProjectStore.getState().apply((x) => updateItem(x, p.items[0].id, { width: 1 + i / 1000 }))
    expect(useProjectStore.getState().past.length).toBe(HISTORY_LIMIT)
  })

  it('salva automaticamente no armazenamento local', async () => {
    jest.useFakeTimers()
    const stop = startAutosave(500)
    const p = loadResidence()
    useProjectStore.getState().apply((x) => ({ ...x, name: 'Renomeado' }))
    expect(useProjectStore.getState().saveState).toBe('pendente')
    await jest.advanceTimersByTimeAsync(600)
    expect((await getRepository().load(p.id))?.name).toBe('Renomeado')
    expect(useProjectStore.getState().saveState).toBe('salvo')
    stop()
    jest.useRealTimers()
  })

  it('grava pendências ao ir para segundo plano', async () => {
    const p = loadResidence()
    useProjectStore.getState().apply((x) => ({ ...x, description: 'x' }))
    await flushPendingSave()
    expect((await getRepository().load(p.id))?.description).toBe('x')
  })

  it('informa falha de gravação sem perder os dados em memória', async () => {
    loadResidence()
    const repo = getRepository()
    jest.spyOn(repo, 'save').mockRejectedValueOnce(new Error('disco cheio'))
    useProjectStore.getState().apply((x) => ({ ...x, description: 'y' }))
    await useProjectStore.getState().saveNow()
    expect(useProjectStore.getState().saveState).toBe('erro')
    expect(useProjectStore.getState().saveError).toMatch(/disco cheio/)
    expect(useProjectStore.getState().project!.description).toBe('y')
  })
})
