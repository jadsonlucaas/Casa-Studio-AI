import { useRef, useState } from 'react'
import { GripHorizontal, X } from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { useImageUrl } from './PhotosTab'
import { Select } from '../ui/primitives'

/** Painel flutuante de referências: permanece aberto durante a edição para comparar foto × projeto. */
export function PhotoPanel() {
  const open = useUIStore((s) => s.photosPanelOpen)
  const id = useUIStore((s) => s.photoCompareId)
  const setId = useUIStore((s) => s.setPhotoCompareId)
  const setOpen = useUIStore((s) => s.setPhotosPanelOpen)
  const project = useProjectStore((s) => s.project)
  const [pos, setPos] = useState({ x: 24, y: 24 })
  const [w, setW] = useState(360)
  const [opacity, setOpacity] = useState(1)
  const drag = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null)
  const current = project?.referenceImages.find((i) => i.id === id) ?? project?.referenceImages[0] ?? null
  const { url } = useImageUrl(current?.id ?? null)
  if (!open || !project) return null
  const room = current?.roomId ? project.rooms.find((r) => r.id === current.roomId)?.name : null
  return (
    <div
      className="absolute z-40 overflow-hidden rounded-lg border border-border bg-panel shadow-2xl"
      style={{ left: pos.x, top: pos.y, width: w }}
      data-testid="photo-panel"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="flex cursor-move items-center gap-2 border-b border-border bg-panel-2 px-2 py-1"
        onPointerDown={(e) => {
          drag.current = { sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y }
          ;(e.target as Element).setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (drag.current) setPos({ x: drag.current.x + e.clientX - drag.current.sx, y: drag.current.y + e.clientY - drag.current.sy })
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <GripHorizontal size={14} className="text-muted" />
        <span className="flex-1 truncate text-[12px] font-medium">Referência: {current?.name ?? '—'}</span>
        <button aria-label="Fechar painel de referências" className="rounded p-0.5 hover:bg-border" onClick={() => setOpen(false)} onPointerDown={(e) => e.stopPropagation()}>
          <X size={14} />
        </button>
      </div>
      {project.referenceImages.length === 0 ? (
        <p className="p-3 text-[12px] text-muted">Importe fotografias na aba “Fotografias de referência”.</p>
      ) : (
        <>
          <div className="bg-black/80">{url ? <img src={url} alt={current?.name} className="block w-full" style={{ opacity }} /> : <div className="h-40" />}</div>
          <div className="flex flex-col gap-2 p-2 text-[12px]">
            <Select value={current?.id ?? ''} options={project.referenceImages.map((i) => ({ value: i.id, label: i.name }))} onChange={(v) => setId(v)} />
            <div className="flex items-center gap-2 text-muted">
              {room ? `Ambiente: ${room}` : 'Sem ambiente associado'}
              <div className="flex-1" />
              <label className="flex items-center gap-1">
                Opacidade
                <input type="range" min={0.2} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
              </label>
              <label className="flex items-center gap-1">
                Tamanho
                <input type="range" min={240} max={720} step={20} value={w} onChange={(e) => setW(Number(e.target.value))} />
              </label>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
