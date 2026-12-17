import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { useSyncStore } from '../../sync/syncStore'
import { getImage } from '../../persistence/db'
import { addItem } from '../../domain/operations'
import { makeItemFromCatalog } from '../../domain/factory'
import { polygonCentroid } from '../../domain/geometry'
import { getCatalogEntry } from '../../domain/catalog'
import { CONFIDENCE_LABEL, PHOTO_CATALOG, PHOTO_MATERIALS, draftOverrides, guessToDraft, type FurnitureDraft } from '../../domain/photoFurniture'
import type { ReferenceImage } from '../../domain/schema'
import { Badge, Button, ColorInput, Dialog, Field, LengthInput, Select, inputCls } from '../ui/primitives'
import { useImageUrl } from './PhotosTab'

type Step = { s: 'intro'; error?: string } | { s: 'loading' } | { s: 'review'; draft: FurnitureDraft }

const FIELD_LABEL: Record<string, string> = { width: 'largura', depth: 'profundidade', height: 'altura' }

/**
 * Cria um móvel do catálogo a partir de uma fotografia (estimativa por IA, sempre revisada antes de entrar no projeto).
 * A análise só acontece quando o usuário clica em "Analisar foto".
 */
export function PhotoFurnitureDialog({ img, onClose }: { img: ReferenceImage | null; onClose: () => void }) {
  return (
    <Dialog open={!!img} onClose={onClose} title="Criar móvel a partir da foto" width={560} testId="photo-furniture">
      {img && <Body key={img.id} img={img} onClose={onClose} />}
    </Dialog>
  )
}

function Body({ img, onClose }: { img: ReferenceImage; onClose: () => void }) {
  const { url } = useImageUrl(img.id)
  const email = useSyncStore((s) => s.email)
  const enabled = useSyncStore((s) => s.enabled)
  const unit = useProjectStore((s) => s.project!.settings.unit)
  const [hint, setHint] = useState('')
  const [step, setStep] = useState<Step>({ s: 'intro' })

  const analyze = async () => {
    setStep({ s: 'loading' })
    try {
      const blob = await getImage(img.id)
      if (!blob) throw new Error('Arquivo da imagem não encontrado no armazenamento local.')
      const { analyzeFurniturePhoto } = await import('../../sync/analyzeFurniture')
      const raw = await analyzeFurniturePhoto(blob, hint)
      const draft = guessToDraft(raw)
      setStep({ s: 'review', draft })
    } catch (e) {
      setStep({ s: 'intro', error: e instanceof Error && e.message ? e.message : 'Não foi possível analisar a foto.' })
    }
  }

  const add = (d: FurnitureDraft) => {
    const project = useProjectStore.getState().project!
    const room = project.rooms.find((r) => r.id === img.roomId) ?? project.rooms[project.rooms.length - 1]
    const pos = room ? polygonCentroid(room.polygon) : { x: 0, y: 0 }
    const item = makeItemFromCatalog(d.catalogId, project.floors[0].id, { x: Math.round(pos.x * 100) / 100, y: Math.round(pos.y * 100) / 100 }, draftOverrides(d, img.name))
    useProjectStore.getState().apply((p) => addItem(p, item))
    useUIStore.getState().select([{ type: 'item', id: item.id }])
    useUIStore.getState().toast(`"${item.name}" adicionado com medidas estimadas. Confira e ajuste no painel à direita.`, 'sucesso')
    onClose()
  }

  if (step.s === 'review') return <Review draft={step.draft} unit={unit} onChange={(draft) => setStep({ s: 'review', draft })} onAdd={add} onBack={() => setStep({ s: 'intro' })} />

  const loggedIn = enabled && !!email
  return (
    <div className="flex flex-col gap-3">
      {url && <img src={url} alt={img.name} className="mx-auto max-h-56 rounded object-contain" />}
      <Field label="Qual móvel? (opcional)" hint="Útil quando há vários móveis na foto. Ex.: “o sofá cinza”, “a estante da esquerda”.">
        <input className={inputCls} value={hint} maxLength={200} onChange={(e) => setHint(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-testid="photo-furniture-hint" />
      </Field>
      <p className="rounded-md bg-panel-2 p-2 text-[11px] text-muted" data-testid="photo-furniture-privacy">
        Ao analisar, uma cópia reduzida desta foto (sem localização nem outros metadados) é enviada pela sua conta na nuvem para a IA da Anthropic, que estima o tipo, as medidas e as cores do móvel. A foto não fica guardada pela análise. Nada entra no projeto antes de você revisar.
      </p>
      {!loggedIn && (
        <p className="text-[12px] text-danger" data-testid="photo-furniture-login">
          Entre na sua conta (botão de sincronização no topo) para usar a análise por IA.
        </p>
      )}
      {step.s === 'intro' && step.error && (
        <p className="text-[12px] text-danger" role="alert" data-testid="photo-furniture-error">
          {step.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {!loggedIn && enabled && (
          <Button variant="ghost" onClick={() => useUIStore.getState().setDialog('sync')}>
            Entrar na conta
          </Button>
        )}
        <Button variant="accent" disabled={!loggedIn || step.s === 'loading'} onClick={() => void analyze()} data-testid="photo-furniture-analyze">
          <Sparkles size={14} /> {step.s === 'loading' ? 'Analisando…' : 'Analisar foto'}
        </Button>
      </div>
    </div>
  )
}

function Review({ draft, unit, onChange, onAdd, onBack }: { draft: FurnitureDraft; unit: Parameters<typeof LengthInput>[0]['unit']; onChange: (d: FurnitureDraft) => void; onAdd: (d: FurnitureDraft) => void; onBack: () => void }) {
  const set = (patch: Partial<FurnitureDraft>) => onChange({ ...draft, ...patch })
  const catalogOptions = PHOTO_CATALOG.map((c) => ({ value: c.id, label: c.name }))
  const materialOptions = PHOTO_MATERIALS.map((m) => ({ value: m.id, label: m.name }))
  const onType = (id: string) => {
    const e = getCatalogEntry(id)
    if (!e) return
    // Troca de tipo: mantém as medidas estimadas e ajusta só os parâmetros de sofá.
    set({ catalogId: id, sofa: e.sofa ? { ...structuredClone(e.sofa), closedDepth: draft.depth, openDepth: Math.max(e.sofa.openDepth, draft.depth) } : undefined })
  }
  return (
    <div className="flex flex-col gap-3" data-testid="photo-furniture-review">
      <div className="flex items-center gap-2">
        <Badge tone="provisional" title="Medidas e posição estimadas pela IA">
          Estimado
        </Badge>
        <span className="text-[12px] text-muted" data-testid="photo-furniture-confidence">
          Confiança da IA: {CONFIDENCE_LABEL[draft.confidence]}
        </span>
      </div>
      {draft.notes && <p className="text-[12px] text-muted">{draft.notes}</p>}
      {draft.replaced.length > 0 && (
        <p className="text-[12px] text-danger">A estimativa de {draft.replaced.map((f) => FIELD_LABEL[f] ?? f).join(', ')} parecia impossível e foi trocada pela medida típica do catálogo.</p>
      )}
      <Field label="Nome">
        <input className={inputCls} value={draft.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} data-testid="photo-furniture-name" />
      </Field>
      <Field label="Tipo (forma usada na planta e no 3D)">
        <Select value={draft.catalogId} options={catalogOptions} onChange={onType} testId="photo-furniture-type" />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Largura">
          <LengthInput meters={draft.width} unit={unit} min={0.02} max={6} onCommit={(width) => set({ width })} testId="photo-furniture-width" />
        </Field>
        <Field label="Profundidade">
          <LengthInput meters={draft.depth} unit={unit} min={0.02} max={6} onCommit={(depth) => set({ depth, sofa: draft.sofa ? { ...draft.sofa, closedDepth: depth, openDepth: Math.max(draft.sofa.openDepth, depth) } : undefined })} testId="photo-furniture-depth" />
        </Field>
        <Field label="Altura">
          <LengthInput meters={draft.height} unit={unit} min={0.02} max={6} onCommit={(height) => set({ height })} testId="photo-furniture-height" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Material">
          <Select value={draft.materialId} options={materialOptions} onChange={(materialId) => set({ materialId })} testId="photo-furniture-material" />
        </Field>
        <Field label="Cor">
          <ColorInput value={draft.color} onChange={(color) => set({ color })} testId="photo-furniture-color" />
        </Field>
      </div>
      <Field label="Acabamento">
        <input className={inputCls} value={draft.finishLabel} maxLength={200} onChange={(e) => set({ finishLabel: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
      </Field>
      <Field label="Situação" hint="Use “existente” só se este móvel já está na casa.">
        <Select
          value={draft.status}
          options={[
            { value: 'planejado', label: 'Planejado (ainda não está na casa)' },
            { value: 'existente', label: 'Existente (já está na casa)' },
          ]}
          onChange={(status) => set({ status })}
          testId="photo-furniture-status"
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onBack}>
          Voltar
        </Button>
        <Button variant="accent" onClick={() => onAdd(draft)} data-testid="photo-furniture-add">
          Adicionar ao projeto
        </Button>
      </div>
    </div>
  )
}
