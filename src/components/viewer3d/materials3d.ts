import * as THREE from 'three'
import { getMaterial, type MaterialPattern } from '../../domain/materials'
import type { Finish } from '../../domain/schema'

/**
 * Texturas procedurais (geradas em canvas) — sem arquivos externos.
 * Cache por padrão+cor; liberadas com disposeTextures().
 */
const cache = new Map<string, THREE.CanvasTexture>()

function shade(hex: string, f: number) {
  const c = new THREE.Color(hex)
  c.multiplyScalar(f)
  return `#${c.getHexString()}`
}

function drawPattern(ctx: CanvasRenderingContext2D, size: number, pattern: MaterialPattern, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, size, size)
  const rnd = mulberry(pattern.length * 97 + color.length)
  switch (pattern) {
    case 'piso_grande':
    case 'ceramica': {
      ctx.strokeStyle = shade(color, 0.82)
      ctx.lineWidth = pattern === 'ceramica' ? 4 : 3
      ctx.strokeRect(0, 0, size, size)
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = shade(color, 0.96 + rnd() * 0.08)
        ctx.globalAlpha = 0.25
        ctx.fillRect(rnd() * size, rnd() * size, 30 + rnd() * 60, 30 + rnd() * 60)
      }
      ctx.globalAlpha = 1
      break
    }
    case 'tabuas': {
      const planks = 4
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = shade(color, 0.9 + rnd() * 0.18)
        ctx.fillRect(0, (i * size) / planks, size, size / planks)
        ctx.strokeStyle = shade(color, 0.7)
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(0, (i * size) / planks)
        ctx.lineTo(size, (i * size) / planks)
        ctx.stroke()
        ctx.beginPath()
        const jx = rnd() * size
        ctx.moveTo(jx, (i * size) / planks)
        ctx.lineTo(jx, ((i + 1) * size) / planks)
        ctx.stroke()
      }
      break
    }
    case 'marmore': {
      // Veios finos e sinuosos em diagonal, com alguns mais marcados (repete sem emenda visível).
      const veio = (alpha: number, width: number) => {
        ctx.globalAlpha = alpha
        ctx.lineWidth = width
        ctx.beginPath()
        let x = rnd() * size
        let y = 0
        ctx.moveTo(x, y)
        while (y < size) {
          const nx = x + (rnd() - 0.35) * 40
          const ny = y + 18 + rnd() * 22
          ctx.quadraticCurveTo(x + (rnd() - 0.5) * 30, (y + ny) / 2, nx, ny)
          x = nx
          y = ny
        }
        ctx.stroke()
      }
      ctx.strokeStyle = shade(color, 0.72)
      for (let i = 0; i < 6; i++) veio(0.35, 0.8 + rnd())
      ctx.strokeStyle = shade(color, 0.55)
      for (let i = 0; i < 2; i++) veio(0.5, 1.2 + rnd() * 1.5)
      ctx.globalAlpha = 1
      break
    }
    case 'veios': {
      ctx.strokeStyle = shade(color, 0.8)
      ctx.globalAlpha = 0.5
      for (let i = 0; i < 26; i++) {
        ctx.lineWidth = 1 + rnd() * 2
        ctx.beginPath()
        const y = rnd() * size
        ctx.moveTo(0, y)
        ctx.bezierCurveTo(size / 3, y + rnd() * 10 - 5, (2 * size) / 3, y + rnd() * 10 - 5, size, y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      break
    }
    case 'concreto':
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = shade(color, 0.85 + rnd() * 0.3)
        ctx.globalAlpha = 0.35
        ctx.fillRect(rnd() * size, rnd() * size, 2 + rnd() * 5, 2 + rnd() * 5)
      }
      ctx.globalAlpha = 1
      break
    case 'tecido':
      ctx.strokeStyle = shade(color, 0.88)
      ctx.lineWidth = 1
      for (let i = 0; i < size; i += 4) {
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i, size)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, i + 2)
        ctx.lineTo(size, i + 2)
        ctx.stroke()
      }
      break
    case 'escovado':
      ctx.globalAlpha = 0.3
      for (let i = 0; i < 160; i++) {
        ctx.strokeStyle = shade(color, 0.85 + rnd() * 0.3)
        ctx.beginPath()
        const y = rnd() * size
        ctx.moveTo(0, y)
        ctx.lineTo(size, y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      break
    default:
      break
  }
}

function mulberry(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function getPatternTexture(pattern: MaterialPattern, color: string): THREE.CanvasTexture | null {
  if (pattern === 'liso') return null
  const key = `${pattern}|${color}`
  let t = cache.get(key)
  if (!t) {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    drawPattern(canvas.getContext('2d')!, size, pattern, color)
    t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
    cache.set(key, t)
  }
  return t
}

export function disposeTextures() {
  for (const t of cache.values()) t.dispose()
  cache.clear()
}

/**
 * Cria material PBR simplificado a partir de um acabamento.
 * `uvMeters`: tamanho (em metros) que 1 unidade de UV representa
 * (ShapeGeometry usa metros → 1; caixas usam 0..1 → dimensão da face).
 */
export function makeMaterial(finish: Finish, uvSize: [number, number] = [1, 1], opts: { side?: THREE.Side; emissive?: string } = {}) {
  const def = getMaterial(finish.materialId)
  const tex = getPatternTexture(def.pattern, finish.color)
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? '#ffffff' : finish.color,
    roughness: Math.max(0.05, 1 - finish.gloss * 0.9),
    metalness: def.metalness,
    transparent: finish.opacity < 1,
    opacity: finish.opacity,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: finish.opacity >= 0.99,
  })
  if (opts.emissive) {
    mat.emissive = new THREE.Color(opts.emissive)
    mat.emissiveIntensity = 0.8
  }
  if (tex) {
    const t = tex.clone()
    t.needsUpdate = true
    const module = Math.max(0.01, def.patternSize * finish.textureScale)
    t.repeat.set(uvSize[0] / module, uvSize[1] / module)
    t.rotation = (finish.textureRotation * Math.PI) / 180
    t.center.set(0.5, 0.5)
    mat.map = t
  }
  return mat
}
