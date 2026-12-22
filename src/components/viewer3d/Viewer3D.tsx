import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { Box, Eye, EyeOff, Layers, Rotate3d, Sun, SquareDashed, ArrowDownToLine, Camera, PersonStanding } from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { useCameraStore, usePrefsStore, openPhotoStudio, useUIStore, type CameraPreset } from '../../store/uiStore'
import { BLINDEX_GLASS, blindexLeaves } from '../../domain/blindex'
import type { BlindexMode, Floor, Item, Opening, Project, Room, Wall, WallFace } from '../../domain/schema'
import { openingSpans, polygonBounds, polygonCentroid, wallAngleDeg, wallLength, wallSolidPieces, wallPolygon, itemWorldFootprint, deg2rad } from '../../domain/geometry'
import { makeMaterial, disposeTextures } from './materials3d'
import { ItemMesh } from './ItemMesh'
import { counterCutouts, isCounter, seatBasinPatch } from '../../domain/basin'
import { updateItem, isEditable } from '../../domain/operations'
import { Button, Tip } from '../ui/primitives'
import { WalkPad, type WalkInput } from '../mobile/WalkPad'
import { resolvePosition, walkCommand, walkStep, type WalkOptions } from '../../domain/walk'

/** Na perspectiva interna, paredes, batentes, janelas e móveis cadastrados bloqueiam a passagem. */
const WALK_OPTS: WalkOptions = { items: true }
import { useIsMobile } from '../../hooks/useIsMobile'

declare global {
  interface Window {
    __CASA_3D__?: {
      getObject: (name: string) => { x: number; y: number; z: number; rotY: number; size: [number, number, number] } | null
      count: (prefix: string) => number
      camera: () => { x: number; y: number; z: number; tx: number; ty: number; tz: number } | null
    }
  }
}

export function Viewer3D() {
  const project = useProjectStore((s) => s.project)!
  const cam = useCameraStore()
  const dark = usePrefsStore((s) => s.theme) === 'escuro'
  const [hover, setHover] = useState(false)
  // Controle de toque para caminhar: só no layout de celular ou em telas de toque (no notebook nada muda)
  const mobile = useIsMobile()
  const coarse = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches, [])
  const touchWalk = (mobile || coarse) && cam.preset === 'interna'
  const walkInput = useRef<WalkInput>({ x: 0, y: 0 })

  return (
    <div className="relative h-full w-full" data-testid="viewer-3d" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <Canvas shadows={cam.shadows ? { type: THREE.PCFShadowMap } : false} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} onPointerMissed={() => useUIStore.getState().clearSelection()}>
        <color attach="background" args={[dark ? '#14181c' : '#e9edf0']} />
        <Suspense fallback={null}>
          <Scene project={project} keyboardActive={hover} walkInput={walkInput} />
        </Suspense>
      </Canvas>
      <CameraToolbar touch={mobile || coarse} />
      {touchWalk && <WalkPad input={walkInput} />}
    </div>
  )
}

function CameraToolbar({ touch = false }: { touch?: boolean }) {
  const cam = useCameraStore()
  const presets: { id: CameraPreset; label: string; icon: React.ReactNode }[] = [
    { id: 'perspectiva', label: 'Perspectiva', icon: <Rotate3d size={14} /> },
    { id: 'superior', label: 'Vista superior', icon: <ArrowDownToLine size={14} /> },
    { id: 'isometrica', label: 'Isométrica', icon: <Box size={14} /> },
    { id: 'interna', label: touch ? 'Perspectiva interna (controle na tela para andar)' : 'Perspectiva interna (setas para andar)', icon: <PersonStanding size={14} /> },
  ]
  return (
    <div className="absolute left-2 top-2 flex flex-wrap gap-1 rounded-lg border border-border bg-panel/90 p-1 shadow backdrop-blur" data-testid="camera-toolbar">
      {presets.map((p) => (
        <Tip key={p.id} label={p.label}>
          <Button size="sm" variant="ghost" active={cam.preset === p.id} onClick={() => cam.setPreset(p.id)} data-testid={`cam-${p.id}`}>
            {p.icon}
            <span className="hidden xl:inline">{p.label.split(' (')[0]}</span>
          </Button>
        </Tip>
      ))}
      <div className="mx-0.5 w-px bg-border" />
      <Tip label={cam.showWalls ? 'Ocultar paredes' : 'Exibir paredes'}>
        <Button size="sm" variant="ghost" active={cam.showWalls} onClick={() => cam.toggle('showWalls')} data-testid="toggle-walls-3d">
          {cam.showWalls ? <Eye size={14} /> : <EyeOff size={14} />} Paredes
        </Button>
      </Tip>
      <Tip label={cam.showCeiling ? 'Ocultar teto' : 'Exibir teto'}>
        <Button size="sm" variant="ghost" active={cam.showCeiling} onClick={() => cam.toggle('showCeiling')} data-testid="toggle-ceiling-3d">
          <SquareDashed size={14} /> Teto
        </Button>
      </Tip>
      <Tip label={cam.showFurniture ? 'Ocultar móveis' : 'Exibir móveis'}>
        <Button size="sm" variant="ghost" active={cam.showFurniture} onClick={() => cam.toggle('showFurniture')} data-testid="toggle-furniture-3d">
          <Layers size={14} /> Móveis
        </Button>
      </Tip>
      <Tip label="Sombras">
        <Button size="sm" variant="ghost" active={cam.shadows} onClick={() => cam.toggle('shadows')}>
          <Sun size={14} />
        </Button>
      </Tip>
      {touch && (
        <Button size="sm" variant="ghost" onClick={openPhotoStudio} data-testid="take-photos-3d">
          <Camera size={14} /> Fotos
        </Button>
      )}
    </div>
  )
}

function projectBounds(p: Project) {
  const pts = [...p.walls.flatMap(wallPolygon), ...p.rooms.flatMap((r) => r.polygon), ...p.items.flatMap(itemWorldFootprint)]
  if (!pts.length) return { cx: 0, cz: 0, size: 6 }
  const b = polygonBounds(pts)
  return { cx: (b.minX + b.maxX) / 2, cz: (b.minY + b.maxY) / 2, size: Math.max(b.maxX - b.minX, b.maxY - b.minY, 2) }
}

function Scene({ project, keyboardActive, walkInput }: { project: Project; keyboardActive: boolean; walkInput: React.MutableRefObject<WalkInput> }) {
  const cam = useCameraStore()
  const controls = useRef<OrbitControlsImpl>(null)
  const [dragging, setDragging] = useState(false)
  const bounds = useMemo(() => projectBounds(project), [project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const { scene, camera, size } = useThree()

  useEffect(() => () => disposeTextures(), [])

  // Ponte de testes: inspeção do grafo de cena (fonte: os mesmos dados do projeto)
  useEffect(() => {
    window.__CASA_3D__ = {
      getObject: (name) => {
        const o = scene.getObjectByName(name)
        if (!o) return null
        const box = new THREE.Box3().setFromObject(o)
        const size = box.getSize(new THREE.Vector3())
        return { x: o.position.x, y: o.position.y, z: o.position.z, rotY: o.rotation.y, size: [size.x, size.y, size.z] }
      },
      count: (prefix) => {
        let n = 0
        scene.traverse((o) => {
          if (o.name.startsWith(prefix)) n++
        })
        return n
      },
      camera: () => {
        const c = controls.current
        if (!c) return null
        const p = c.object.position
        return { x: p.x, y: p.y, z: p.z, tx: c.target.x, ty: c.target.y, tz: c.target.z }
      },
    }
  }, [scene])

  useEffect(() => {
    ;(window as unknown as { __CASA_3D_PROJECT__: (x: number, y: number, z: number) => { x: number; y: number } }).__CASA_3D_PROJECT__ = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera)
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height }
    }
  }, [camera, size])

  const ortho = cam.preset === 'superior' || cam.preset === 'isometrica'
  const target = useMemo<[number, number, number]>(() => {
    if (cam.preset === 'interna') {
      const sala = project.rooms.find((r) => r.name.toLowerCase().includes('sala')) ?? project.rooms[0]
      const c = sala ? polygonCentroid(sala.polygon) : { x: bounds.cx, y: bounds.cz }
      return [c.x, 1.55, c.y - 0.5]
    }
    return [bounds.cx, cam.preset === 'superior' ? 0 : 0.9, bounds.cz]
  }, [cam.preset, cam.nonce, bounds]) // eslint-disable-line react-hooks/exhaustive-deps

  const position = useMemo<[number, number, number]>(() => {
    const s = bounds.size
    switch (cam.preset) {
      case 'superior':
        return [bounds.cx, 30, bounds.cz + 0.0001]
      case 'isometrica':
        return [bounds.cx + 20, 20, bounds.cz + 20]
      case 'interna': {
        return [target[0], 1.6, target[2] + 1.6]
      }
      default:
        return [bounds.cx + s * 0.9, s * 1.25, bounds.cz + s * 1.5]
    }
  }, [cam.preset, cam.nonce, bounds, target])

  // Última posição válida da câmera na perspectiva interna (base da colisão contínua).
  const lastValid = useRef<{ x: number; y: number } | null>(null)

  // Aplica preset ao trocar
  useEffect(() => {
    const c = controls.current
    if (!c) return
    let pos = position
    let tgt = target
    if (cam.preset === 'interna') {
      // Começa num ponto livre (fora de paredes e móveis), mantendo a direção do olhar.
      const free = resolvePosition(project, { x: position[0], y: position[2] }, WALK_OPTS)
      const dx = free.x - position[0]
      const dz = free.y - position[2]
      pos = [free.x, position[1], free.y]
      tgt = [target[0] + dx, target[1], target[2] + dz]
      lastValid.current = free
    } else lastValid.current = null
    c.target.set(...tgt)
    c.object.position.set(...pos)
    c.object.lookAt(...tgt)
    c.update()
  }, [position, target]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Move a câmera (e o alvo) com o mecanismo único de colisão. */
  const moveCamera = (c: OrbitControlsImpl, next: { x: number; y: number }) => {
    const pos = c.object.position
    const mv = new THREE.Vector3(next.x - pos.x, 0, next.y - pos.z)
    pos.add(mv)
    c.target.add(mv)
    lastValid.current = { x: pos.x, y: pos.z }
  }

  // Navegação pelo ambiente com setas (quando o mouse está sobre o 3D)
  useEffect(() => {
    if (!keyboardActive) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const c = controls.current
      if (!c || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
      if (useUIStore.getState().selection.length && cam.preset !== 'interna') return
      e.preventDefault()
      e.stopImmediatePropagation()
      const dir = new THREE.Vector3().subVectors(c.target, c.object.position)
      dir.y = 0
      dir.normalize()
      const step = e.shiftKey ? 0.5 : 0.15
      const forward = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
      const strafe = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (cam.preset === 'interna') {
        // Caminhando dentro da casa: mesmo mecanismo de colisão do joystick e do toque.
        const pos = c.object.position
        moveCamera(c, walkCommand(project, { x: pos.x, y: pos.z }, { x: dir.x, y: dir.z }, forward, strafe, step, WALK_OPTS))
      } else {
        // Vistas externas (câmera fora da casa): desloca a vista, sem colisão.
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0))
        const mv = new THREE.Vector3().addScaledVector(dir, forward * step).addScaledVector(right, strafe * step)
        c.object.position.add(mv)
        c.target.add(mv)
      }
      c.update()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [keyboardActive, cam.preset, project]) // eslint-disable-line react-hooks/exhaustive-deps

  // Caminhada por toque (perspectiva interna): andar para frente/trás e virar, sem atravessar paredes
  useFrame((_, delta) => {
    const c = controls.current
    if (!c || cam.preset !== 'interna') return
    const inp = walkInput.current
    const dt = Math.min(delta, 0.1)
    const pos = c.object.position
    let changed = false
    if (inp.x) {
      const off = new THREE.Vector3().subVectors(c.target, pos)
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), -inp.x * 1.4 * dt)
      c.target.copy(pos).add(off)
      changed = true
    }
    if (inp.y) {
      const dir = new THREE.Vector3().subVectors(c.target, pos)
      dir.y = 0
      moveCamera(c, walkCommand(project, { x: pos.x, y: pos.z }, { x: dir.x, y: dir.z }, Math.sign(inp.y), 0, Math.abs(inp.y) * 1.2 * dt, WALK_OPTS))
      changed = true
    }
    // Guarda de colisão para QUALQUER outro deslocamento (girar/arrastar/rolar o mouse, inércia):
    // o trajeto desde a última posição válida passa pela mesma colisão contínua.
    const lv = lastValid.current
    if (!lv) lastValid.current = resolvePosition(project, { x: pos.x, y: pos.z }, WALK_OPTS)
    else if (Math.abs(pos.x - lv.x) > 1e-6 || Math.abs(pos.z - lv.y) > 1e-6) {
      const ok = walkStep(project, lv, { x: pos.x, y: pos.z }, WALK_OPTS)
      if (Math.abs(ok.x - pos.x) > 1e-6 || Math.abs(ok.y - pos.z) > 1e-6) {
        moveCamera(c, ok)
        changed = true
      } else lastValid.current = ok
    }
    if (changed) c.update()
  })

  const isoZoom = 600 / Math.max(4, bounds.size * 1.6)

  return (
    <>
      {ortho ? (
        <OrthographicCamera key={`o-${cam.preset}`} makeDefault position={position} zoom={isoZoom * 1.8} near={0.1} far={200} />
      ) : (
        <PerspectiveCamera key="p" makeDefault position={position} fov={cam.preset === 'interna' ? 70 : 45} near={0.05} far={200} />
      )}
      <OrbitControls
        ref={controls}
        makeDefault
        enabled={!dragging}
        enableDamping
        dampingFactor={0.12}
        target={target}
        maxPolarAngle={cam.preset === 'superior' ? 0.0001 : Math.PI / 2 - 0.02}
        enableRotate={cam.preset !== 'superior'}
        minDistance={cam.preset === 'interna' ? 0.01 : 0.5}
        screenSpacePanning
      />
      <HouseScene project={project} showWalls={cam.showWalls} showCeiling={cam.showCeiling} showFurniture={cam.showFurniture} onDragState={setDragging} />
    </>
  )
}

/** Luzes, terreno e a casa (ambientes, paredes e móveis). Usada no visualizador e em "Tirar fotos". */
export function HouseScene({ project, showWalls, showCeiling, showFurniture, onDragState }: { project: Project; showWalls: boolean; showCeiling: boolean; showFurniture: boolean; onDragState: (b: boolean) => void }) {
  const floor = project.floors[0]
  const bounds = useMemo(() => projectBounds(project), [project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <hemisphereLight args={['#ffffff', '#b9b3a6', 0.9]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        position={[bounds.cx + 6, 10, bounds.cz + 8]}
        intensity={1.3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-bias={-0.0005}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[bounds.cx, -0.011, bounds.cz]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#b9bfb6" roughness={1} />
      </mesh>
      {project.rooms.filter((r) => r.visible).map((r) => (
        <RoomFloor key={r.id} room={r} />
      ))}
      {showCeiling && project.rooms.filter((r) => r.visible).map((r) => <RoomCeiling key={r.id} room={r} floor={floor} />)}
      {project.walls
        .filter((w) => w.visible)
        .map((w) => (
          <WallMesh key={w.id} wall={w} openings={project.openings.filter((o) => o.wallId === w.id && o.visible)} cutaway={!showWalls} />
        ))}
      {showFurniture &&
        project.items
          .filter((i) => i.visible)
          .map((it) => <ItemNode key={it.id} item={it} project={project} onDragState={onDragState} ceilingHeight={floor.ceilingHeight} />)}
    </>
  )
}

function RoomFloor({ room }: { room: Room }) {
  const geom = useMemo(() => {
    const s = new THREE.Shape(room.polygon.map((p) => new THREE.Vector2(p.x, p.y)))
    return new THREE.ShapeGeometry(s)
  }, [room.polygon])
  const mat = useMemo(() => makeMaterial(room.floorFinish, [1, 1], { side: THREE.DoubleSide }), [room.floorFinish])
  useEffect(() => () => (geom.dispose(), mat.map?.dispose(), mat.dispose()), [geom, mat])
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    useUIStore.getState().select([{ type: 'room', id: room.id }])
  }
  return <mesh name={`room-${room.id}`} geometry={geom} material={mat} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} receiveShadow onClick={select} />
}

function RoomCeiling({ room, floor }: { room: Room; floor: Floor }) {
  const geom = useMemo(() => new THREE.ShapeGeometry(new THREE.Shape(room.polygon.map((p) => new THREE.Vector2(p.x, p.y)))), [room.polygon])
  const mat = useMemo(() => makeMaterial(room.ceilingFinish, [1, 1], { side: THREE.DoubleSide }), [room.ceilingFinish])
  useEffect(() => () => (geom.dispose(), mat.map?.dispose(), mat.dispose()), [geom, mat])
  return <mesh name={`ceiling-${room.id}`} geometry={geom} material={mat} rotation={[Math.PI / 2, 0, 0]} position={[0, floor.ceilingHeight, 0]} />
}

function WallMesh({ wall, openings, cutaway }: { wall: Wall; openings: Opening[]; cutaway: boolean }) {
  const sel = useUIStore((s) => s.selection.some((r) => r.id === wall.id))
  const L = wallLength(wall)
  const t = wall.thickness
  const ang = -deg2rad(wallAngleDeg(wall))
  const pieces = useMemo(() => {
    const ps = wallSolidPieces(wall, openings)
    if (!cutaway) return ps
    // Corte: paredes rebaixadas a 0,25 m para visualizar o interior
    return ps.filter((p) => p.v0 < 0.25).map((p) => ({ ...p, v1: Math.min(p.v1, 0.25) }))
  }, [wall, openings, cutaway])
  const edgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: sel ? '#0d9488' : '#cbc8c0', roughness: 0.9 }), [sel])
  useEffect(() => () => edgeMat.dispose(), [edgeMat])

  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    useUIStore.getState().select([{ type: 'wall', id: wall.id }])
  }
  return (
    <group name={`wall-${wall.id}`} position={[wall.start.x, 0, wall.start.y]} rotation={[0, ang, 0]} onClick={select}>
      {pieces.map((p, i) => (
        <WallPieceMesh key={i} piece={p} t={t} faces={wall.faces} edgeMat={edgeMat} />
      ))}
      {!cutaway &&
        openingSpans(wall, openings).map((s) => <OpeningMesh key={s.opening.id} opening={s.opening} u0={s.u0} u1={s.u1} v0={s.v0} v1={s.v1} t={t} L={L} />)}
    </group>
  )
}

function WallPieceMesh({ piece, t, faces, edgeMat }: { piece: { u0: number; u1: number; v0: number; v1: number }; t: number; faces: Wall['faces']; edgeMat: THREE.Material }) {
  const w = piece.u1 - piece.u0
  const h = piece.v1 - piece.v0
  const right = useFaceMaterial(faces.right, w, h)
  const left = useFaceMaterial(faces.left, w, h)
  // Ordem dos materiais da BoxGeometry: +x, -x, +y, -y, +z (direita), -z (esquerda)
  const mats = useMemo(() => [edgeMat, edgeMat, edgeMat, edgeMat, right, left], [edgeMat, right, left])
  return (
    <group>
      <mesh position={[(piece.u0 + piece.u1) / 2, (piece.v0 + piece.v1) / 2, 0]} material={mats} castShadow receiveShadow>
        <boxGeometry args={[w, h, t]} />
      </mesh>
      {(['right', 'left'] as const).map((side) => {
        const wc = faces[side].wainscot
        if (!wc || piece.v0 >= wc.height) return null
        const top = Math.min(piece.v1, wc.height)
        const hh = top - piece.v0
        const z = (side === 'right' ? 1 : -1) * (t / 2 + 0.003)
        return <WainscotMesh key={side} x={(piece.u0 + piece.u1) / 2} y={piece.v0 + hh / 2} z={z} w={w} h={hh} finish={wc.finish} />
      })}
    </group>
  )
}

function WainscotMesh({ x, y, z, w, h, finish }: { x: number; y: number; z: number; w: number; h: number; finish: WallFace['finish'] }) {
  const mat = useMemo(() => makeMaterial(finish, [w, h]), [finish, w, h])
  useEffect(() => () => (mat.map?.dispose(), mat.dispose()), [mat])
  return (
    <mesh position={[x, y, z]} material={mat} receiveShadow>
      <boxGeometry args={[w, h, 0.005]} />
    </mesh>
  )
}

function useFaceMaterial(face: WallFace, w: number, h: number) {
  const m = useMemo(() => makeMaterial(face.finish, [w, h]), [face.finish, w, h])
  useEffect(() => () => (m.map?.dispose(), m.dispose()), [m])
  return m
}

function OpeningMesh({ opening, u0, u1, v0, v1, t }: { opening: Opening; u0: number; u1: number; v0: number; v1: number; t: number; L: number }) {
  const w = u1 - u0
  const h = v1 - v0
  const mat = useMemo(() => makeMaterial(opening.finish, [w, h]), [opening.finish, w, h])
  useEffect(() => () => (mat.map?.dispose(), mat.dispose()), [mat])
  const sel = useUIStore((s) => s.selection.some((r) => r.id === opening.id))
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    useUIStore.getState().select([{ type: 'opening', id: opening.id }])
  }
  const cx = (u0 + u1) / 2
  const cy = (v0 + v1) / 2
  if (opening.kind === 'opening') return <group name={`opening-${opening.id}`} />
  if (opening.blindex)
    return (
      <group name={`opening-${opening.id}`} onClick={select}>
        <BlindexMesh opening={opening} mode={opening.blindex} mat={mat} cx={cx} cy={cy} w={w} h={h} t={t} />
        {sel && (
          <mesh position={[cx, cy, 0]}>
            <boxGeometry args={[w, h, t + 0.02]} />
            <meshBasicMaterial color="#0d9488" wireframe />
          </mesh>
        )}
      </group>
    )
  if (opening.kind === 'door')
    return (
      <group name={`opening-${opening.id}`} onClick={select}>
        <mesh position={[cx, cy, 0]} material={mat} castShadow>
          <boxGeometry args={[w - 0.02, h - 0.01, 0.04]} />
        </mesh>
        <mesh position={[u1 - 0.1, v0 + 1.0, 0.03]}>
          <boxGeometry args={[0.1, 0.02, 0.03]} />
          <meshStandardMaterial color="#9a9a9a" metalness={0.8} roughness={0.3} />
        </mesh>
        {sel && (
          <mesh position={[cx, cy, 0]}>
            <boxGeometry args={[w, h, t + 0.02]} />
            <meshBasicMaterial color="#0d9488" wireframe />
          </mesh>
        )}
      </group>
    )
  return (
    <group name={`opening-${opening.id}`} onClick={select}>
      <mesh position={[cx, cy, 0]}>
        <boxGeometry args={[w - 0.04, h - 0.04, 0.01]} />
        <meshStandardMaterial color="#bcd9e6" transparent opacity={0.3} roughness={0.05} depthWrite={false} />
      </mesh>
      {[
        [cx, v0 + 0.02, w, 0.04],
        [cx, v1 - 0.02, w, 0.04],
        [u0 + 0.02, cy, 0.04, h],
        [u1 - 0.02, cy, 0.04, h],
        [cx, cy, 0.03, h],
      ].map(([x, y, sw, sh], i) => (
        <mesh key={i} position={[x, y, 0]} material={mat}>
          <boxGeometry args={[sw, sh, Math.min(0.06, t)]} />
        </mesh>
      ))}
      {sel && (
        <mesh position={[cx, cy, 0]}>
          <boxGeometry args={[w, h, t + 0.02]} />
          <meshBasicMaterial color="#0d9488" wireframe />
        </mesh>
      )}
    </group>
  )
}

/** Item no 3D. Selecionável e ARRASTÁVEL sobre o piso (edição pelo 3D atualiza o 2D). */
function ItemNode({ item, project, onDragState }: { item: Item; project: Project; onDragState: (b: boolean) => void; ceilingHeight: number }) {
  const selected = useUIStore((s) => s.selection.some((r) => r.id === item.id))
  const drag = useRef<{ offset: THREE.Vector3; plane: THREE.Plane } | null>(null)
  const cutouts = useMemo(() => (isCounter(item) ? counterCutouts(item, project.items) : undefined), [item, project.items])

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const ui = useUIStore.getState()
    if (!selected) {
      if (e.shiftKey) ui.toggleSelect({ type: 'item', id: item.id })
      else ui.select([{ type: 'item', id: item.id }])
      return
    }
    if (!isEditable(project, { type: 'item', id: item.id })) return
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -item.elevation)
    const hit = new THREE.Vector3()
    if (!e.ray.intersectPlane(plane, hit)) return
    drag.current = { offset: new THREE.Vector3(item.position.x - hit.x, 0, item.position.y - hit.z), plane }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    useProjectStore.getState().checkpoint()
    onDragState(true)
  }
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const hit = new THREE.Vector3()
    if (!e.ray.intersectPlane(d.plane, hit)) return
    const st = useProjectStore.getState()
    const settings = st.project!.settings
    let x = hit.x + d.offset.x
    let y = hit.z + d.offset.z
    if (settings.snap) {
      x = Math.round(x / settings.gridSize) * settings.gridSize
      y = Math.round(y / settings.gridSize) * settings.gridSize
    }
    st.apply(
      (p) => {
        const n = updateItem(p, item.id, { position: { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 } })
        const moved = n.items.find((i) => i.id === item.id)
        const seat = moved && seatBasinPatch(n.items, moved)
        return seat ? updateItem(n, item.id, seat) : n
      },
      { record: false },
    )
  }
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return
    drag.current = null
    ;(e.target as Element).releasePointerCapture?.(e.pointerId)
    onDragState(false)
  }

  return (
    <group
      name={`item-${item.id}`}
      position={[item.position.x, item.elevation, item.position.y]}
      rotation={[0, -deg2rad(item.rotation), 0]}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onClick={(e) => e.stopPropagation()}
    >
      <ItemMesh item={item} selected={selected} cutouts={cutouts} />
    </group>
  )
}

const FITTING = { color: '#c9ccce', metalness: 0.85, roughness: 0.25 }

/** Porta/janela de blindex: folhas de vidro temperado sem moldura e ferragens em inox. */
function BlindexMesh({ opening, mode, mat, cx, cy, w, h, t }: { opening: Opening; mode: BlindexMode; mat: THREE.Material; cx: number; cy: number; w: number; h: number; t: number }) {
  const leaves = blindexLeaves(opening, mode, w)
  const door = opening.kind === 'door'
  const railD = Math.min(0.05, t)
  return (
    <>
      {leaves.map((l, i) => (
        <mesh key={`g${i}`} position={[cx + l.u, cy, l.z]} material={mat}>
          <boxGeometry args={[l.width, h - (mode === 'correr' ? 0.05 : 0.012), BLINDEX_GLASS]} />
        </mesh>
      ))}
      {/* Trilho superior (correr) ou perfil fino no topo e na base (janelas). */}
      {(mode === 'correr' || !door) && (
        <mesh position={[cx, cy + h / 2 - 0.0125, 0]}>
          <boxGeometry args={[w, 0.025, railD]} />
          <meshStandardMaterial {...FITTING} />
        </mesh>
      )}
      {!door && (
        <mesh position={[cx, cy - h / 2 + 0.0125, 0]}>
          <boxGeometry args={[w, 0.025, railD]} />
          <meshStandardMaterial {...FITTING} />
        </mesh>
      )}
      {/* Puxadores tubulares nas folhas que abrem. */}
      {leaves.map((l, i) =>
        l.handle === undefined ? null : (
          <mesh key={`p${i}`} position={[cx + l.handle, cy - h / 2 + 1.0, l.z + (l.z >= 0 ? 0.02 : -0.02)]}>
            <cylinderGeometry args={[0.012, 0.012, 0.6, 12]} />
            <meshStandardMaterial {...FITTING} />
          </mesh>
        ),
      )}
      {/* Ferragens de pivô (porta de abrir): pequenas peças no topo e na base. */}
      {leaves.map((l, i) =>
        l.pivot === undefined
          ? null
          : [cy + h / 2 - 0.04, cy - h / 2 + 0.04].map((y, k) => (
              <mesh key={`f${i}${k}`} position={[cx + l.pivot!, y, 0]}>
                <boxGeometry args={[0.12, 0.06, 0.03]} />
                <meshStandardMaterial {...FITTING} />
              </mesh>
            )),
      )}
    </>
  )
}
