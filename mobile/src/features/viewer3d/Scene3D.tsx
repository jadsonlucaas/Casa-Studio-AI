import { memo, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber/native'
import type { Item, Point, Project, Room } from '@shared/domain/schema'
import { itemPrims, matOf, wallPrims, type MatSpec, type Prim } from './sceneData'

export interface OrbitState {
  theta: number
  phi: number
  radius: number
  target: [number, number, number]
}

export interface SceneToggles {
  walls: boolean
  ceiling: boolean
  furniture: boolean
}

/** Cena 3D nativa (expo-gl + three.js via React Three Fiber), gerada da mesma fonte de dados da planta. */
export function Scene3D({
  project,
  orbit,
  toggles,
  selectedId,
  background,
}: {
  project: Project
  orbit: OrbitState
  toggles: SceneToggles
  selectedId: string | null
  background: string
}) {
  return (
    <Canvas frameloop="demand" camera={{ fov: 55, near: 0.02, far: 200, position: [6, 6, 6] }} style={{ flex: 1 }} gl={{ antialias: true }}>
      <color attach="background" args={[background]} />
      <CameraRig orbit={orbit} />
      <hemisphereLight args={['#ffffff', '#b9b3a8', 0.9]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[5, 9, 4]} intensity={1.15} />
      <directionalLight position={[-6, 5, -3]} intensity={0.35} />
      {project.rooms.map((r) => (
        <RoomMeshes key={r.id} room={r} ceilingHeight={project.floors[0].ceilingHeight} showCeiling={toggles.ceiling} />
      ))}
      {toggles.walls && <WallMeshes project={project} />}
      {toggles.furniture &&
        project.items.filter((i) => i.visible).map((it) => <ItemMesh key={it.id} item={it} selected={it.id === selectedId} />)}
    </Canvas>
  )
}

function CameraRig({ orbit }: { orbit: OrbitState }) {
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const [tx, ty, tz] = orbit.target
    const sinPhi = Math.sin(orbit.phi)
    camera.position.set(
      tx + orbit.radius * sinPhi * Math.sin(orbit.theta),
      ty + orbit.radius * Math.cos(orbit.phi),
      tz + orbit.radius * sinPhi * Math.cos(orbit.theta),
    )
    camera.lookAt(tx, ty, tz)
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, invalidate, orbit])
  return null
}

function Material({ mat, selected }: { mat: MatSpec; selected?: boolean }) {
  return (
    <meshStandardMaterial
      color={mat.color}
      roughness={mat.roughness}
      metalness={mat.metalness}
      transparent={mat.opacity < 1}
      opacity={mat.opacity}
      emissive={selected ? '#0d9488' : '#000000'}
      emissiveIntensity={selected ? 0.35 : 0}
    />
  )
}

/** Forma do polígono da planta (x, y) no plano do shape (x, -y), para girar -90° em X. */
function planShape(poly: Point[]) {
  const s = new THREE.Shape()
  poly.forEach((q, i) => (i === 0 ? s.moveTo(q.x, -q.y) : s.lineTo(q.x, -q.y)))
  s.closePath()
  return s
}

const RoomMeshes = memo(function RoomMeshes({
  room,
  ceilingHeight,
  showCeiling,
}: {
  room: Room
  ceilingHeight: number
  showCeiling: boolean
}) {
  const geom = useMemo(() => new THREE.ShapeGeometry(planShape(room.polygon)), [room.polygon])
  useEffect(() => () => geom.dispose(), [geom])
  if (!room.visible) return null
  return (
    <group>
      <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <Material mat={matOf(room.floorFinish)} />
      </mesh>
      {showCeiling && (
        <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, ceilingHeight, 0]}>
          <meshStandardMaterial color={room.ceilingFinish.color} side={THREE.DoubleSide} roughness={0.9} />
        </mesh>
      )}
    </group>
  )
})

const WallMeshes = memo(function WallMeshes({ project }: { project: Project }) {
  const prims = useMemo(() => wallPrims(project), [project])
  return (
    <group>
      {prims.map((p) => (
        <PrimMesh key={p.key} prim={p} />
      ))}
    </group>
  )
})

const ItemMesh = memo(function ItemMesh({ item, selected }: { item: Item; selected: boolean }) {
  const prims = useMemo(() => itemPrims(item), [item])
  return (
    <group position={[item.position.x, item.elevation, item.position.y]} rotation={[0, (-item.rotation * Math.PI) / 180, 0]}>
      {prims.map((p) => (
        <PrimMesh key={p.key} prim={p} selected={selected} />
      ))}
    </group>
  )
})

function PrimMesh({ prim, selected }: { prim: Prim; selected?: boolean }) {
  if (prim.kind === 'box') {
    return (
      <mesh position={prim.position} rotation={[0, prim.rotationY, 0]}>
        <boxGeometry args={prim.size} />
        <Material mat={prim.mat} selected={selected} />
      </mesh>
    )
  }
  if (prim.kind === 'cyl') {
    return (
      <mesh position={prim.position}>
        <cylinderGeometry args={[prim.radius, prim.radius, prim.height, 24]} />
        <Material mat={prim.mat} selected={selected} />
      </mesh>
    )
  }
  return <PrismMesh prim={prim} selected={selected} />
}

function PrismMesh({ prim, selected }: { prim: Extract<Prim, { kind: 'prism' }>; selected?: boolean }) {
  const geom = useMemo(
    () => new THREE.ExtrudeGeometry(planShape(prim.polygon), { depth: prim.y1 - prim.y0, bevelEnabled: false }),
    [prim.polygon, prim.y0, prim.y1],
  )
  useEffect(() => () => geom.dispose(), [geom])
  return (
    <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, prim.y0, 0]}>
      <Material mat={prim.mat} selected={selected} />
    </mesh>
  )
}
