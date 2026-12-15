import { base64ToBytes, bytesToBase64, nativeImageCodec } from '@/services/sync/codec'
import { useProjectStore } from '@/stores/projectStore'
import { getRepository } from '@/services/persistence'
import { createResidenceProject } from '@shared/domain/seed'
import { updateItem } from '@shared/domain/operations'

describe('Sincronização no app nativo', () => {
  it('converte fotografias base64 ↔ bytes sem perdas (todos os tamanhos de resto)', async () => {
    for (const len of [0, 1, 2, 3, 4, 5, 255, 1024]) {
      const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) % 256)
      const b64 = bytesToBase64(bytes)
      expect(b64).toBe(Buffer.from(bytes).toString('base64'))
      expect([...base64ToBytes(b64)]).toEqual([...bytes])
    }
    const buf = nativeImageCodec.toUpload({ base64: Buffer.from([1, 2, 3]).toString('base64'), type: 'image/png', size: 3 }) as ArrayBuffer
    expect([...new Uint8Array(buf)]).toEqual([1, 2, 3])
  })

  it('gravação com versão desatualizada (projeto atualizado pela nuvem durante a edição) vira cópia, sem sobrescrever', async () => {
    const p = createResidenceProject()
    await getRepository().save(p, { pristine: true })
    useProjectStore.getState().load(p, await getRepository().localVersion(p.id))
    // A sincronização grava uma versão nova enquanto o usuário edita.
    await getRepository().save({ ...p, name: 'Versão da nuvem' })
    useProjectStore.getState().apply((x) => updateItem(x, x.items[0].id, { width: 1.77 }))
    await useProjectStore.getState().saveNow()
    const st = useProjectStore.getState()
    expect(st.project!.id).not.toBe(p.id)
    expect(st.project!.name).toContain('(cópia de conflito)')
    expect((await getRepository().load(p.id))!.name).toBe('Versão da nuvem')
    expect((await getRepository().load(st.project!.id))!.items[0].width).toBe(1.77)
  })
})
