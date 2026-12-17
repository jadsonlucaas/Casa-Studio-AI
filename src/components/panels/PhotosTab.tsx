import { useEffect, useRef, useState } from 'react'
import { Columns2, Maximize2, Sparkles, Trash2, Upload } from 'lucide-react'
import { PhotoFurnitureDialog } from './PhotoFurnitureDialog'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { addReferenceImage, removeReferenceImage, updateReferenceImage } from '../../domain/operations'
import { nowIso, uid } from '../../domain/factory'
import { deleteImage, getImage, putImage } from '../../persistence/db'
import { Button, Dialog, Select, TextInput } from '../ui/primitives'
import { confirmAction } from '../../store/hooks'
import type { ReferenceImage } from '../../domain/schema'

/** Carrega a imagem do IndexedDB como URL local (blob:). Nada sai do computador. */
export function useImageUrl(id: string | null) {
  const [url, setUrl] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let u: string | null = null
    let alive = true
    setUrl(null)
    setMissing(false)
    if (!id) return
    void getImage(id).then((b) => {
      if (!alive) return
      if (!b) return setMissing(true)
      u = URL.createObjectURL(b)
      setUrl(u)
    })
    return () => {
      alive = false
      if (u) URL.revokeObjectURL(u)
    }
  }, [id])
  return { url, missing }
}

const MAX_BYTES = 25 * 1024 * 1024

export function PhotosTab() {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const toast = useUIStore((s) => s.toast)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<ReferenceImage | null>(null)
  const [furnitureFrom, setFurnitureFrom] = useState<ReferenceImage | null>(null)

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    const sel = useUIStore.getState().selection
    const roomId = sel.length === 1 && sel[0].type === 'room' ? sel[0].id : null
    let ok = 0
    for (const f of Array.from(files)) {
      // Somente imagens rasterizadas (SVG e outros formatos ativos não são aceitos, nem pela nuvem).
      if (!/^image\/(png|jpeg|jpg|webp|gif|heic|heif|avif|bmp)$/.test(f.type)) {
        toast(`"${f.name}" não é uma imagem e foi ignorado.`, 'erro')
        continue
      }
      if (f.size > MAX_BYTES) {
        toast(`"${f.name}" excede 25 MB e foi ignorado.`, 'erro')
        continue
      }
      const id = uid('img')
      await putImage(id, project.id, f)
      const t = nowIso()
      const img: ReferenceImage = { id, type: 'referenceImage', name: f.name.replace(/\.[^.]+$/, ''), roomId, mime: f.type, size: f.size, createdAt: t, updatedAt: t }
      apply((p) => addReferenceImage(p, img))
      ok++
    }
    setBusy(false)
    if (ok) toast(`${ok} fotografia(s) importada(s) e armazenada(s) localmente.`, 'sucesso')
  }

  const groups = [...project.rooms.map((r) => ({ id: r.id as string | null, name: r.name })), { id: null, name: 'Sem ambiente' }]
  const roomOptions = [{ value: '', label: 'Sem ambiente' }, ...project.rooms.map((r) => ({ value: r.id, label: r.name }))]

  return (
    <div className="p-3">
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" data-testid="photo-input" onChange={(e) => void onFiles(e.target.files).then(() => (e.target.value = ''))} />
      <Button variant="accent" className="w-full" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="photo-upload">
        <Upload size={14} /> {busy ? 'Importando…' : 'Importar fotografias'}
      </Button>
      <p className="mt-2 text-[11px] text-muted">As fotografias ficam somente neste navegador (IndexedDB) e são incluídas no backup JSON. Selecione um ambiente antes de importar para associá-las automaticamente.</p>
      {groups.map((g) => {
        const list = project.referenceImages.filter((i) => i.roomId === g.id)
        if (!list.length) return null
        return (
          <div key={g.id ?? 'none'} className="mt-3">
            <h4 className="py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              {g.name} ({list.length})
            </h4>
            <div className="flex flex-col gap-2">
              {list.map((img) => (
                <PhotoCard
                  key={img.id}
                  img={img}
                  roomOptions={roomOptions}
                  onView={() => setViewing(img)}
                  onCompare={() => useUIStore.getState().setPhotoCompareId(img.id)}
                  onFurniture={() => setFurnitureFrom(img)}
                  onRename={(name) => apply((p) => updateReferenceImage(p, img.id, { name }))}
                  onRoom={(roomId) => apply((p) => updateReferenceImage(p, img.id, { roomId: roomId || null }))}
                  onDelete={async () => {
                    const ok = await confirmAction({ title: 'Excluir fotografia', message: `Excluir a fotografia "${img.name}"? Esta ação remove o arquivo do armazenamento local.`, confirmLabel: 'Excluir', danger: true })
                    if (!ok) return
                    apply((p) => removeReferenceImage(p, img.id))
                    await deleteImage(img.id)
                    if (useUIStore.getState().photoCompareId === img.id) useUIStore.getState().setPhotoCompareId(null)
                    toast('Fotografia excluída.', 'info')
                  }}
                />
              ))}
            </div>
          </div>
        )
      })}
      {!project.referenceImages.length && <p className="mt-4 text-center text-muted">Nenhuma fotografia importada.</p>}
      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name ?? ''} width={1100} testId="photo-viewer">
        {viewing && <FullImage id={viewing.id} />}
      </Dialog>
      <PhotoFurnitureDialog img={furnitureFrom} onClose={() => setFurnitureFrom(null)} />
    </div>
  )
}

function FullImage({ id }: { id: string }) {
  const { url, missing } = useImageUrl(id)
  if (missing) return <p className="text-danger">Arquivo da imagem não encontrado no armazenamento local.</p>
  return url ? <img src={url} alt="" className="mx-auto max-h-[75vh] max-w-full rounded" /> : <p className="text-muted">Carregando…</p>
}

function PhotoCard({
  img,
  roomOptions,
  onView,
  onCompare,
  onFurniture,
  onRename,
  onRoom,
  onDelete,
}: {
  img: ReferenceImage
  roomOptions: { value: string; label: string }[]
  onView: () => void
  onCompare: () => void
  onFurniture: () => void
  onRename: (n: string) => void
  onRoom: (id: string) => void
  onDelete: () => void
}) {
  const { url, missing } = useImageUrl(img.id)
  return (
    <div className="overflow-hidden rounded-lg border border-border" data-testid="photo-card">
      <button className="block h-28 w-full bg-panel-2" onClick={onView} title="Ampliar">
        {url ? <img src={url} alt={img.name} className="h-full w-full object-cover" /> : <span className="text-[11px] text-muted">{missing ? 'Arquivo ausente' : 'Carregando…'}</span>}
      </button>
      <div className="flex flex-col gap-1.5 p-2">
        <TextInput value={img.name} onCommit={onRename} testId="photo-name" />
        <Select value={img.roomId ?? ''} options={roomOptions} onChange={onRoom} testId="photo-room" />
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={onView} aria-label="Ampliar">
            <Maximize2 size={13} /> Ampliar
          </Button>
          <Button size="sm" variant="ghost" onClick={onCompare} aria-label="Comparar com o projeto" data-testid="photo-compare">
            <Columns2 size={13} /> Comparar
          </Button>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" className="text-danger" onClick={onDelete} aria-label="Excluir fotografia" data-testid="photo-delete">
            <Trash2 size={13} />
          </Button>
        </div>
        <Button size="sm" variant="ghost" className="w-full" onClick={onFurniture} title="A IA estima tipo, medidas e cores; você revisa antes de inserir" data-testid="photo-furniture-open">
          <Sparkles size={13} /> Criar móvel a partir da foto
        </Button>
      </div>
    </div>
  )
}
