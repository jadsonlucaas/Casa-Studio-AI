import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { shapeOf } from '../../domain/catalog'
import { cabinetPieces } from '../../domain/niche'
import { itemFootprintDepth, itemLocalFootprint } from '../../domain/geometry'
import type { Item, Point } from '../../domain/schema'
import { BASIN_RIM } from '../../domain/basin'
import { makeMaterial } from './materials3d'

/** Gera a geometria paramétrica simplificada do item (coordenadas locais; frente em +Z). */
/** `cutouts`: furos no tampo (bancada com cuba), em coordenadas locais da planta. */
export function ItemMesh({ item, selected, cutouts }: { item: Item; selected: boolean; cutouts?: Point[][] }) {
  const shape = shapeOf(item.catalogId)
  const w = item.width
  const d = itemFootprintDepth(item)
  const h = item.height

  const main = useMemo(() => makeMaterial(item.finish, [w, h]), [item.finish, w, h])
  const accent = useMemo(
    () => new THREE.MeshStandardMaterial({ color: item.accentColor ?? item.finish.color, roughness: 0.45, metalness: item.accentColor === '#c9a54a' ? 0.8 : 0.1 }),
    [item.accentColor, item.finish.color],
  )
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1b1b1b', roughness: 0.35, metalness: 0.2 }), [])
  const glass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#cfe8f0', transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false }), [])
  useEffect(() => () => [main, accent, dark, glass].forEach((m) => { m.map?.dispose(); m.dispose() }), [main, accent, dark, glass])

  const box = (key: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: THREE.Material = main) => (
    <mesh key={key} name={key === 'nicheBack' ? `niche-${item.id}` : undefined} position={[x, y, z]} castShadow receiveShadow material={mat}>
      <boxGeometry args={[Math.max(0.001, sx), Math.max(0.001, sy), Math.max(0.001, sz)]} />
    </mesh>
  )

  const slabMat = useMemo(() => (cutouts?.length ? makeMaterial(item.finish, [1, 1]) : null), [item.finish, cutouts?.length])
  useEffect(() => () => { slabMat?.map?.dispose(); slabMat?.dispose() }, [slabMat])
  const chrome = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9dcdf', roughness: 0.18, metalness: 0.9 }), [])
  useEffect(() => () => chrome.dispose(), [chrome])

  const parts: React.ReactNode[] = []
  switch (shape) {
    case 'sofa': {
      const s = item.sofa!
      const seatH = Math.min(0.45, h * 0.5)
      const backT = Math.min(0.22, item.depth * 0.25)
      const arm = s.armWidth
      const top = -d / 2
      const bodyD = s.sofaType === 'retratil' ? s.closedDepth : item.depth
      // base / assento do corpo
      parts.push(box('base', 0, seatH / 2, top + bodyD / 2, w, seatH, bodyD))
      parts.push(box('back', 0, h / 2, top + backT / 2, w, h, backT))
      parts.push(box('armL', -w / 2 + arm / 2, (seatH + 0.2) / 2, top + bodyD / 2, arm, seatH + 0.2, bodyD))
      parts.push(box('armR', w / 2 - arm / 2, (seatH + 0.2) / 2, top + bodyD / 2, arm, seatH + 0.2, bodyD))
      if ((s.sofaType === 'L' || s.sofaType === 'chaise') && s.chaiseLength > item.depth) {
        const fp = itemLocalFootprint(item)
        const xs = fp.filter((p) => Math.abs(p.y - (top + s.chaiseLength)) < 1e-6).map((p) => p.x)
        const x0 = Math.min(...xs)
        const x1 = Math.max(...xs)
        const ext = s.chaiseLength - item.depth
        parts.push(box('chaise', (x0 + x1) / 2, seatH / 2, top + item.depth + ext / 2, x1 - x0, seatH, ext))
      }
      if (s.sofaType === 'retratil' && d > s.closedDepth + 0.001) {
        const ext = d - s.closedDepth
        parts.push(box('retract', 0, seatH * 0.4, top + s.closedDepth + ext / 2, w - 2 * arm, seatH * 0.8, ext))
      }
      break
    }
    case 'armchair':
      parts.push(box('seat', 0, 0.22, 0, w, 0.44, d))
      parts.push(box('back', 0, h / 2, -d / 2 + 0.09, w, h, 0.18))
      parts.push(box('al', -w / 2 + 0.08, 0.32, 0, 0.16, 0.64, d))
      parts.push(box('ar', w / 2 - 0.08, 0.32, 0, 0.16, 0.64, d))
      break
    case 'table': {
      const topT = 0.035
      parts.push(
        <mesh key="top" position={[0, h - topT / 2, 0]} castShadow receiveShadow material={main}>
          <RoundedSlab w={w} d={d} t={topT} r={item.cornerRadius} />
        </mesh>,
      )
      const legW = 0.04
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        parts.push(box(`leg${sx}${sz}`, sx * (w / 2 - 0.08), (h - topT) / 2, sz * (d / 2 - 0.08), legW, h - topT, legW, accent))
      break
    }
    case 'chair':
      parts.push(box('seat', 0, 0.45, 0, w, 0.04, d, main))
      parts.push(box('back', 0, 0.45 + (h - 0.45) / 2, -d / 2 + 0.02, w, h - 0.45, 0.03, main))
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        parts.push(box(`l${sx}${sz}`, sx * (w / 2 - 0.03), 0.225, sz * (d / 2 - 0.03), 0.03, 0.45, 0.03, accent))
      break
    case 'bed':
      parts.push(box('frame', 0, 0.15, 0, w, 0.3, d, accent))
      parts.push(box('mattress', 0, 0.3 + (h - 0.3) / 2, 0.02, w - 0.04, h - 0.3, d - 0.06))
      parts.push(box('p1', -w / 4, h + 0.05, -d / 2 + 0.25, w / 2 - 0.12, 0.1, 0.32, glassless('#ffffff')))
      parts.push(box('p2', w / 4, h + 0.05, -d / 2 + 0.25, w / 2 - 0.12, 0.1, 0.32, glassless('#ffffff')))
      break
    case 'cabinet': {
      for (const pc of cabinetPieces(w, h, d, item.niche)) parts.push(box(pc.key, pc.x, pc.y, pc.z, pc.sx, pc.sy, pc.sz, pc.role === 'door' && item.accentColor ? accent : main))
      break
    }
    case 'shelf': {
      const cp = item.cabinetProposal
      const t = 0.02
      parts.push(box('back', 0, h / 2, -d / 2 + t / 2, w, h, t))
      parts.push(box('l', -w / 2 + t / 2, h / 2, 0, t, h, d))
      parts.push(box('r', w / 2 - t / 2, h / 2, 0, t, h, d))
      parts.push(box('top', 0, h - t / 2, 0, w, t, d))
      parts.push(box('bot', 0, t / 2, 0, w, t, d))
      const vertical = h >= w
      const comps = 4 // quatro compartimentos visíveis
      const shelves: number[] = []
      for (let i = 1; i < comps; i++) {
        if (vertical) {
          const y = (h * i) / comps
          shelves.push(y)
          parts.push(box(`s${i}`, 0, y, 0, w - 2 * t, t, d - t, cp?.enabled && cp.glassDoor ? glass : main))
        } else {
          const x = -w / 2 + (w * i) / comps
          parts.push(box(`s${i}`, x, h / 2, 0, t, h - 2 * t, d - t))
        }
      }
      if (cp?.enabled) {
        if (cp.glassDoor) parts.push(box('glassdoor', 0, h / 2, d / 2 + 0.004, w - 0.01, h - 0.01, 0.006, glass))
        if (cp.led) {
          parts.push(
            <mesh key="led" position={[0, h - t - 0.01, d / 2 - 0.03]}>
              <boxGeometry args={[w - 0.06, 0.01, 0.01]} />
              <meshStandardMaterial color="#fff6d8" emissive="#ffe9a8" emissiveIntensity={3} />
            </mesh>,
          )
          parts.push(<pointLight key="ledlight" position={[0, h - 0.06, 0]} intensity={0.6} distance={1.6} color="#ffe9b8" />)
        }
        // Livros e taças distribuídos nos compartimentos (proposta)
        const levels = vertical ? [t, ...shelves] : [t]
        const slotsPerLevel = Math.max(1, Math.floor((w - 0.06) / 0.04))
        for (let b = 0; b < cp.books; b++) {
          const lvl = levels[Math.min(levels.length - 1, Math.floor(b / slotsPerLevel))]
          const idx = b % slotsPerLevel
          const bh = 0.2 + ((b * 37) % 7) / 100
          parts.push(box(`book${b}`, -w / 2 + 0.04 + idx * 0.04, lvl + bh / 2 + t / 2, 0, 0.03, bh, Math.min(0.2, d - 0.06), glassless(['#8b2f2f', '#2f4f8b', '#2f6b3a', '#7a6a2f', '#5a3a6b'][b % 5])))
        }
        for (let g = 0; g < cp.glasses; g++) {
          const lvl = levels[(levels.length - 1 - Math.floor(g / Math.max(1, Math.floor((w - 0.06) / 0.08)))) % levels.length]
          const idx = g % Math.max(1, Math.floor((w - 0.06) / 0.08))
          parts.push(
            <mesh key={`glass${g}`} position={[-w / 2 + 0.06 + idx * 0.08, lvl + t / 2 + 0.06, 0.02]} material={glass}>
              <cylinderGeometry args={[0.028, 0.022, 0.12, 12]} />
            </mesh>,
          )
        }
      }
      break
    }
    case 'tv':
      parts.push(box('frame', 0, h / 2, 0, w, h, d, dark))
      parts.push(
        <mesh key="screen" position={[0, h / 2, d / 2 + 0.001]}>
          <planeGeometry args={[w - 0.02, h - 0.02]} />
          <meshStandardMaterial color="#0b1622" roughness={0.15} metalness={0.3} />
        </mesh>,
      )
      break
    case 'fridge':
      parts.push(box('body', 0, h / 2, 0, w, h, d))
      parts.push(box('gap', 0, h * 0.68, d / 2 + 0.002, w - 0.01, 0.008, 0.004, dark))
      parts.push(box('h1', w / 2 - 0.06, h * 0.82, d / 2 + 0.02, 0.02, 0.3, 0.02, dark))
      parts.push(box('h2', w / 2 - 0.06, h * 0.45, d / 2 + 0.02, 0.02, 0.4, 0.02, dark))
      break
    case 'stove':
      parts.push(box('body', 0, h / 2, 0, w, h, d))
      parts.push(box('top', 0, h + 0.005, 0, w, 0.01, d, dark))
      break
    case 'cooktop': {
      parts.push(box('glass', 0, h / 2, 0, w, h, d, dark))
      const burners: [number, number, number][] = [
        [-w / 4, -d / 4, 0.06],
        [w / 4, -d / 4, 0.06],
        [-w / 4, d / 4, 0.06],
        [w / 4, d / 4, 0.06],
        [0, 0, 0.09],
      ]
      burners.forEach(([x, z, r], i) =>
        parts.push(
          <mesh key={`b${i}`} position={[x, h + 0.003, z]}>
            <cylinderGeometry args={[r, r, 0.006, 20]} />
            <meshStandardMaterial color="#3a3a3a" metalness={0.6} roughness={0.4} />
          </mesh>,
        ),
      )
      break
    }
    case 'sink':
      parts.push(box('cab', 0, (h - 0.03) / 2, 0, w, h - 0.03, d, item.accentColor ? accent : main))
      parts.push(box('top', 0, h - 0.015, 0, w, 0.03, d))
      parts.push(box('bowl', 0, h - 0.01, 0.02, Math.min(0.5, w / 2), 0.012, d - 0.16, dark))
      break
    case 'basin': {
      // Cuba de embutir: origem no topo do tampo; a cuba desce `h` e a aba fica sobre o tampo.
      const r = BASIN_RIM
      const iw = Math.max(0.02, w - 2 * r)
      const id = Math.max(0.02, d - 2 * r)
      const t = 0.006
      const lip = 0.003
      parts.push(box('rimB', 0, lip / 2, -d / 2 + r / 2, w, lip, r))
      parts.push(box('rimF', 0, lip / 2, d / 2 - r / 2, w, lip, r))
      parts.push(box('rimL', -w / 2 + r / 2, lip / 2, 0, r, lip, id))
      parts.push(box('rimR', w / 2 - r / 2, lip / 2, 0, r, lip, id))
      parts.push(box('wallB', 0, -h / 2, -id / 2 + t / 2, iw, h, t))
      parts.push(box('wallF', 0, -h / 2, id / 2 - t / 2, iw, h, t))
      parts.push(box('wallL', -iw / 2 + t / 2, -h / 2, 0, t, h, id))
      parts.push(box('wallR', iw / 2 - t / 2, -h / 2, 0, t, h, id))
      parts.push(box('bottom', 0, -h + t / 2, 0, iw, t, id))
      parts.push(
        <mesh key="drain" position={[0, -h + t + 0.001, 0]} material={dark}>
          <cylinderGeometry args={[0.035, 0.035, 0.002, 24]} />
        </mesh>,
      )
      // Torneira de bancada atrás da cuba.
      const fz = -d / 2 - 0.035
      const fh = 0.3
      const reach = Math.min(0.2, d / 2 + 0.035)
      parts.push(
        <mesh key="fBase" position={[0, 0.02, fz]} castShadow material={chrome}>
          <cylinderGeometry args={[0.025, 0.028, 0.04, 20]} />
        </mesh>,
        <mesh key="fPost" position={[0, fh / 2, fz]} castShadow material={chrome}>
          <cylinderGeometry args={[0.013, 0.013, fh, 16]} />
        </mesh>,
        <mesh key="fArm" position={[0, fh, fz + reach / 2]} rotation={[Math.PI / 2, 0, 0]} castShadow material={chrome}>
          <cylinderGeometry args={[0.011, 0.011, reach, 16]} />
        </mesh>,
        <mesh key="fSpout" position={[0, fh - 0.03, fz + reach]} castShadow material={chrome}>
          <cylinderGeometry args={[0.011, 0.011, 0.06, 16]} />
        </mesh>,
      )
      break
    }
    case 'toilet':
      parts.push(box('tank', 0, 0.55, -d / 2 + 0.09, w, 0.45, 0.18))
      parts.push(
        <mesh key="bowl" position={[0, 0.2, 0.06]} castShadow material={main}>
          <cylinderGeometry args={[w / 2, w / 2.4, 0.4, 20]} />
        </mesh>,
      )
      break
    case 'mirror':
      parts.push(box('m', 0, h / 2, 0, w, h, d, glassless('#dbe9ee', 0.9)))
      break
    case 'shower':
      parts.push(box('tray', 0, 0.02, 0, w, 0.04, d, glassless('#f2f2f2')))
      parts.push(box('g1', 0, h / 2, d / 2, w, h, 0.008, glass))
      parts.push(box('g2', w / 2, h / 2, 0, 0.008, h, d, glass))
      break
    case 'lamp':
      parts.push(
        <mesh key="lamp" position={[0, h / 2, 0]} material={glassless('#fffbe8', 1, '#fff3c4')}>
          <cylinderGeometry args={[w / 2, w / 2, h, 24]} />
        </mesh>,
      )
      parts.push(<pointLight key="light" position={[0, -0.1, 0]} intensity={1.4} distance={5} decay={1.6} color="#fff1d6" />)
      break
    case 'cylinder':
      parts.push(
        <mesh key="c" position={[0, h / 2, 0]} castShadow material={main}>
          <cylinderGeometry args={[w / 2, w / 2, h, 20]} />
        </mesh>,
      )
      break
    case 'ac':
      parts.push(box('ac', 0, h / 2, 0, w, h, d))
      parts.push(box('vent', 0, 0.05, d / 2 - 0.02, w - 0.08, 0.02, 0.04, dark))
      break
    default:
      if (cutouts?.length && slabMat) {
        // Tampo com furo(s) das cubas apoiadas.
        parts.push(
          <mesh key="slab" position={[0, h, 0]} castShadow receiveShadow material={slabMat}>
            <SlabWithHoles outline={itemLocalFootprint(item)} holes={cutouts} t={h} />
          </mesh>,
        )
      } else if (item.counter?.layout === 'L' && item.counter.returnLength > item.depth) {
        // Bancada em L: tampo principal encostado no fundo + retorno até o comprimento total.
        const top = -d / 2
        parts.push(box('box', 0, h / 2, top + item.depth / 2, w, h, item.depth))
        const fp = itemLocalFootprint(item)
        const xs = fp.filter((p) => Math.abs(p.y - (top + item.counter!.returnLength)) < 1e-6).map((p) => p.x)
        const x0 = Math.min(...xs)
        const x1 = Math.max(...xs)
        const ext = item.counter.returnLength - item.depth
        parts.push(box('return', (x0 + x1) / 2, h / 2, top + item.depth + ext / 2, x1 - x0, h, ext))
      } else {
        parts.push(box('box', 0, h / 2, 0, w, h, d))
      }
  }

  return (
    <group>
      {parts}
      {selected && (
        <mesh position={[0, shape === 'basin' ? -h / 2 : h / 2, 0]}>
          <boxGeometry args={[w + 0.03, h + 0.03, d + 0.03]} />
          <meshBasicMaterial color="#0d9488" wireframe transparent opacity={0.9} />
        </mesh>
      )}
    </group>
  )
}

const plainCache = new Map<string, THREE.MeshStandardMaterial>()
function glassless(color: string, opacity = 1, emissive?: string) {
  const k = `${color}|${opacity}|${emissive}`
  let m = plainCache.get(k)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: opacity < 1, opacity })
    if (emissive) {
      m.emissive = new THREE.Color(emissive)
      m.emissiveIntensity = 1.5
    }
    plainCache.set(k, m)
  }
  return m
}

function RoundedSlab({ w, d, t, r }: { w: number; d: number; t: number; r: number }) {
  const geom = useMemo(() => {
    const rr = Math.min(r, w / 2 - 0.001, d / 2 - 0.001)
    if (rr <= 0.001) return new THREE.BoxGeometry(w, t, d)
    const s = new THREE.Shape()
    const x0 = -w / 2
    const y0 = -d / 2
    s.moveTo(x0 + rr, y0)
    s.lineTo(x0 + w - rr, y0)
    s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rr)
    s.lineTo(x0 + w, y0 + d - rr)
    s.quadraticCurveTo(x0 + w, y0 + d, x0 + w - rr, y0 + d)
    s.lineTo(x0 + rr, y0 + d)
    s.quadraticCurveTo(x0, y0 + d, x0, y0 + d - rr)
    s.lineTo(x0, y0 + rr)
    s.quadraticCurveTo(x0, y0, x0 + rr, y0)
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 8 })
    g.rotateX(Math.PI / 2)
    g.translate(0, t / 2, 0)
    return g
  }, [w, d, t, r])
  useEffect(() => () => geom.dispose(), [geom])
  return <primitive object={geom} attach="geometry" />
}

/** Placa (contorno da planta) com furos, extrudada para baixo a partir de y = 0 com espessura `t`. */
function SlabWithHoles({ outline, holes, t }: { outline: Point[]; holes: Point[][]; t: number }) {
  const geom = useMemo(() => {
    const toPath = <T extends THREE.Path>(path: T, pts: Point[]) => {
      pts.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)))
      path.closePath()
      return path
    }
    const shape = toPath(new THREE.Shape(), outline)
    for (const h of holes) shape.holes.push(toPath(new THREE.Path(), h))
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false })
    g.rotateX(Math.PI / 2)
    return g
  }, [outline, holes, t])
  useEffect(() => () => geom.dispose(), [geom])
  return <primitive object={geom} attach="geometry" />
}
