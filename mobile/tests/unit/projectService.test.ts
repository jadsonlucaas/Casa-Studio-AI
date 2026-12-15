import { RESIDENCE_NAME } from '@shared/domain/seed'
import {
  bootstrap,
  createLayoutAlternative,
  createNewProject,
  duplicateProject,
  openProjectById,
  removeProject,
  renameProject,
} from '@/features/projects/projectService'
import { getImageStore, getRepository } from '@/services/persistence'
import { useProjectStore } from '@/stores/projectStore'

describe('serviço de projetos', () => {
  it('cadastra a residência só na primeira abertura e reabre o último projeto', async () => {
    const first = await bootstrap()
    expect(first.name).toBe(RESIDENCE_NAME)
    expect(await getRepository().count()).toBe(1)
    const other = await createNewProject('Apartamento', 'vazio')
    const again = await bootstrap()
    expect(again.id).toBe(other.id)
    expect(await getRepository().count()).toBe(2)
  })

  it('cria alternativa de layout sem alterar o original', async () => {
    const orig = await bootstrap()
    const before = JSON.stringify(await getRepository().load(orig.id))
    const alt = await createLayoutAlternative(orig.id, 'Sofá retrátil')
    expect(alt.layout.parentProjectId).toBe(orig.id)
    expect(alt.name).toBe(`${orig.name} — Sofá retrátil`)
    expect(useProjectStore.getState().project!.id).toBe(alt.id)
    expect(JSON.stringify(await getRepository().load(orig.id))).toBe(before)
  })

  it('duplica com fotografias e exclui projeto com suas fotos', async () => {
    const p = await bootstrap()
    const img = {
      id: 'img_1',
      type: 'referenceImage' as const,
      name: 'Foto',
      roomId: null,
      mime: 'image/png',
      size: 3,
      createdAt: p.createdAt,
      updatedAt: p.createdAt,
    }
    useProjectStore.getState().apply((x) => ({ ...x, referenceImages: [img] }))
    await getImageStore().writeBase64('img_1', p.id, 'AAAA', 'image/png')
    await useProjectStore.getState().saveNow()
    const copy = await duplicateProject(p.id)
    expect(copy.referenceImages[0].id).not.toBe('img_1')
    expect(await getImageStore().readBase64(copy.referenceImages[0].id)).not.toBeNull()
    await removeProject(copy.id)
    expect(await getRepository().load(copy.id)).toBeNull()
    expect(await getImageStore().readBase64(copy.referenceImages[0].id)).toBeNull()
    expect(await getImageStore().readBase64('img_1')).not.toBeNull()
  })

  it('renomeia o projeto aberto e outro projeto', async () => {
    const p = await bootstrap()
    await renameProject(p.id, '  Casa  ')
    expect(useProjectStore.getState().project!.name).toBe('Casa')
    const other = await createNewProject('B', 'vazio')
    await openProjectById(p.id)
    await renameProject(other.id, 'Outro')
    expect((await getRepository().load(other.id))!.name).toBe('Outro')
  })

  it('ao excluir o projeto aberto, abre outro', async () => {
    const p = await bootstrap()
    const b = await createNewProject('B', 'vazio')
    await removeProject(b.id)
    expect(useProjectStore.getState().project!.id).toBe(p.id)
  })
})
