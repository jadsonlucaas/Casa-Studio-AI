/**
 * "Tirar fotos": fotografa a planta 2D e a casa por dentro (cada ambiente, de vários ângulos) e
 * mostra a galeria. Usa um desenho e uma cena 3D próprios, fora da tela, então não mexe na câmera nem nas opções do visualizador.
 * As fotos existem só enquanto a janela está aberta; quem quiser guardar baixa ou compartilha.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { zipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { ArrowLeft, Camera, ChevronLeft, ChevronRight, Download, Loader2, Share } from 'lucide-react'
import { fileSlug } from '../../domain/exchange'
import { interiorShots, PHOTO_EYE, PHOTO_LOOK, planBounds, type PhotoShot } from '../../domain/photoShots'
import type { Project } from '../../domain/schema'
import { downloadBlob } from '../../store/projectActions'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { PlanPhoto } from '../editor2d/PlanPhoto'
import { Button, Dialog, cn } from '../ui/primitives'
import { HouseScene } from './Viewer3D'

const WIDTH = 1600
const HEIGHT = 1200

/** Grupo da planta 2D no filtro da galeria (os demais grupos são os ambientes). */
const PLAN = 'planta'

interface Photo {
  id: string
  /** Id do ambiente ou `PLAN`. */
  group: string
  title: string
  /** Nome do arquivo, sem extensão. */
  file: string
  blob: Blob
  url: string
}

const noop = () => {}

/** Dispara as fotos uma a uma na cena montada ao lado dele. */
function Shooter({ shots, onPhoto, onError }: { shots: PhotoShot[]; onPhoto: (shot: PhotoShot, blob: Blob) => void; onError: () => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    let cancelled = false
    const canvas = gl.domElement
    const camera = new THREE.PerspectiveCamera(62, WIDTH / HEIGHT, 0.05, 200)
    const fail = () => {
      if (!cancelled) onError()
      cancelled = true
    }
    canvas.addEventListener('webglcontextlost', fail)
    void (async () => {
      gl.setPixelRatio(1)
      gl.setSize(WIDTH, HEIGHT, false)
      // A casa não muda entre as fotos: as sombras são calculadas só na primeira.
      gl.shadowMap.autoUpdate = false
      gl.shadowMap.needsUpdate = true
      for (const shot of shots) {
        // Devolve o controle ao navegador para a galeria e o progresso aparecerem.
        await new Promise((r) => setTimeout(r, 0))
        if (cancelled) return
        camera.position.set(shot.position.x, PHOTO_EYE, shot.position.y)
        camera.lookAt(shot.target.x, PHOTO_LOOK, shot.target.y)
        gl.render(scene, camera)
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92))
        if (cancelled) return
        if (!blob) return fail()
        onPhoto(shot, blob)
      }
    })().catch(fail)
    return () => {
      cancelled = true
      canvas.removeEventListener('webglcontextlost', fail)
    }
  }, [gl, scene, shots, onPhoto, onError])
  return null
}

/** Nomes de arquivo sem repetição (dois ambientes podem ter o mesmo nome). */
function namedPhotos(photos: Photo[]) {
  const used = new Set<string>()
  return photos.map((p) => {
    const ext = p.blob.type === 'image/png' ? 'png' : 'jpg'
    let name = `${p.file}.${ext}`
    for (let n = 2; used.has(name); n++) name = `${p.file}-${n}.${ext}`
    used.add(name)
    return { name, blob: p.blob }
  })
}

/** Em celular/tablet, a folha de compartilhar é o caminho para salvar no app Fotos. */
function canShareFiles() {
  if (!window.matchMedia?.('(pointer: coarse)').matches || !navigator.canShare) return false
  return navigator.canShare({ files: [new File([new Uint8Array(1)], 'foto.jpg', { type: 'image/jpeg' })] })
}

async function savePhotos(photos: Photo[], project: Project, share: boolean) {
  const files = namedPhotos(photos)
  if (share) {
    try {
      await navigator.share({ files: files.map((f) => new File([f.blob], f.name, { type: f.blob.type })) })
    } catch (e) {
      // Fechar a folha de compartilhar sem escolher nada não é erro.
      if (!(e instanceof DOMException && e.name === 'AbortError')) useUIStore.getState().toast('Não foi possível compartilhar as fotos. Tente salvar uma por vez.', 'erro')
    }
    return
  }
  if (files.length === 1) return downloadBlob(files[0].name, files[0].blob)
  const entries: Record<string, Uint8Array> = {}
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer())
  // JPEG já é comprimido: só junta os arquivos.
  const zip = zipSync(entries, { level: 0 })
  downloadBlob(`fotos-${fileSlug(project.name)}.zip`, new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }))
}

export function PhotoStudio() {
  // Retrato do projeto no momento do clique: uma sincronização no meio não mistura versões.
  const [project] = useState(() => useProjectStore.getState().project!)
  const shots = useMemo(() => interiorShots(project), [project])
  const share = useMemo(() => canShareFiles(), [])
  const [photos, setPhotos] = useState<Photo[]>([])
  const hasPlan = useMemo(() => planBounds(project) !== null, [project])
  const total = shots.length + (hasPlan ? 1 : 0)
  const [failed, setFailed] = useState(false)
  const status = failed ? 'erro' : photos.length < total ? 'tirando' : 'pronto'
  const [group, setGroup] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const urls = useRef<string[]>([])

  useEffect(
    () => () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      urls.current = []
    },
    [],
  )

  const addPhoto = useCallback((p: Omit<Photo, 'url'>) => {
    const photo = { ...p, url: URL.createObjectURL(p.blob) }
    urls.current.push(photo.url)
    setPhotos((ps) => {
      const rest = ps.filter((q) => q.id !== p.id)
      // A planta abre a galeria, mesmo que fique pronta depois de alguma foto do 3D.
      return p.group === PLAN ? [photo, ...rest] : [...rest, photo]
    })
  }, [])
  const onPlan = useCallback((blob: Blob) => addPhoto({ id: PLAN, group: PLAN, title: 'Planta 2D', file: 'planta-2d', blob }), [addPhoto])
  const onPhoto = useCallback(
    (s: PhotoShot, blob: Blob) =>
      addPhoto({ id: s.id, group: s.roomId, title: `${s.roomName} · foto ${s.index}`, file: `${fileSlug(s.roomName, 'ambiente')}-${String(s.index).padStart(2, '0')}`, blob }),
    [addPhoto],
  )
  const onError = useCallback(() => setFailed(true), [])

  const rooms = project.rooms.filter((r) => shots.some((s) => s.roomId === r.id))
  const skipped = project.rooms.filter((r) => r.visible && !rooms.includes(r))
  const groups = [{ id: null, name: 'Todas' }, ...(hasPlan ? [{ id: PLAN, name: 'Planta 2D' }] : []), ...rooms]
  const shown = group ? photos.filter((p) => p.group === group) : photos
  const openIndex = shown.findIndex((p) => p.id === openId)
  const current = openIndex >= 0 ? shown[openIndex] : null
  const step = (d: number) => setOpenId(shown[(openIndex + d + shown.length) % shown.length].id)
  const close = () => (current ? setOpenId(null) : useUIStore.getState().setDialog(null))
  const SaveIcon = share ? Share : Download
  const touch = 'max-md:h-11 max-md:px-4 max-md:text-[14px]'

  return (
    <>
      {status === 'tirando' && (
        <div className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden" aria-hidden>
          <div style={{ width: WIDTH, height: HEIGHT }}>
            {hasPlan && <PlanPhoto project={project} onPhoto={onPlan} onError={onError} />}
            {shots.length > 0 && (
              <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={1} frameloop="never" gl={{ antialias: true, preserveDrawingBuffer: true }}>
                <color attach="background" args={['#dfe9f0']} />
                <HouseScene project={project} showWalls showCeiling showFurniture onDragState={noop} />
                <Shooter shots={shots} onPhoto={onPhoto} onError={onError} />
              </Canvas>
            )}
          </div>
        </div>
      )}
      <Dialog open onClose={close} title={current ? current.title : 'Fotos da casa'} width={1040} testId="photo-studio">
        {current ? (
          <div
            className="flex flex-col gap-3"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') step(-1)
              if (e.key === 'ArrowRight') step(1)
            }}
          >
            <img src={current.url} alt={current.title} className="max-h-[68vh] w-full rounded-lg bg-panel-2 object-contain" data-testid="photo-large" />
            <div className="flex flex-wrap items-center gap-2">
              <Button autoFocus className={touch} onClick={() => setOpenId(null)} data-testid="photo-back">
                <ArrowLeft size={15} /> Todas as fotos
              </Button>
              <Button className={touch} aria-label="Foto anterior" onClick={() => step(-1)} data-testid="photo-prev">
                <ChevronLeft size={16} />
              </Button>
              <Button className={touch} aria-label="Próxima foto" onClick={() => step(1)} data-testid="photo-next">
                <ChevronRight size={16} />
              </Button>
              <Button variant="accent" className={cn(touch, 'ml-auto')} onClick={() => void savePhotos([current], project, share)} data-testid="photo-save">
                <SaveIcon size={15} /> {share ? 'Salvar foto' : 'Baixar foto'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex items-center gap-2 text-[13px] text-muted" role="status" data-testid="photo-status">
                {status === 'tirando' && <Loader2 size={15} className="animate-spin" />}
                {status === 'tirando' && `Tirando fotos… ${photos.length} de ${total}`}
                {status === 'pronto' && (total ? `${total} ${total === 1 ? 'foto' : 'fotos'}. Elas não ficam salvas no projeto: ${share ? 'salve' : 'baixe'} as que quiser guardar.` : 'Nada para fotografar ainda. Desenhe a planta e tente de novo.')}
                {status === 'erro' && 'Não foi possível terminar as fotos.'}
              </p>
              {status === 'erro' && (
                <Button
                  className={touch}
                  onClick={() => {
                    setPhotos([])
                    setFailed(false)
                  }}
                >
                  <Camera size={15} /> Tirar de novo
                </Button>
              )}
              {shown.length > 0 && (
                <Button variant="accent" className={cn(touch, 'ml-auto')} disabled={status === 'tirando'} onClick={() => void savePhotos(shown, project, share)} data-testid="photos-save-all">
                  <SaveIcon size={15} /> {share ? 'Salvar' : 'Baixar'} {group ? 'estas' : 'todas'} ({shown.length})
                </Button>
              )}
            </div>
            {groups.length > 2 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar as fotos">
                {groups.map((r) => (
                  <Button key={r.id ?? 'todas'} className={touch} active={group === r.id} aria-pressed={group === r.id} onClick={() => setGroup(r.id)} data-testid={`photo-room-${r.id ?? 'todas'}`}>
                    {r.name}
                  </Button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {shown.map((p) => (
                <button key={p.id} className="overflow-hidden rounded-lg border border-border text-left hover:border-accent" onClick={() => setOpenId(p.id)} data-testid="photo-thumb">
                  <img src={p.url} alt="" className={cn('aspect-[4/3] w-full', p.group === PLAN ? 'bg-white object-contain' : 'object-cover')} />
                  <span className="block truncate px-2 py-1 text-[12px]">{p.title}</span>
                </button>
              ))}
            </div>
            {skipped.length > 0 && <p className="text-[12px] text-muted">Sem espaço livre para a câmera em: {skipped.map((r) => r.name).join(', ')}.</p>}
          </div>
        )}
      </Dialog>
    </>
  )
}
