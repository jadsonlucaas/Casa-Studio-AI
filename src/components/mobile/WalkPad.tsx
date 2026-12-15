import { useRef, useState } from 'react'

/** Direção pedida pelo controle de toque: x = virar (−1 esquerda … 1 direita), y = andar (1 frente … −1 trás). */
export interface WalkInput {
  x: number
  y: number
}

const PAD = 128
const KNOB = 52
const MAX = (PAD - KNOB) / 2

/**
 * Controle de toque para caminhar na perspectiva interna (celular/tablet).
 * Empurre para cima para andar, para baixo para voltar e para os lados para virar.
 */
export function WalkPad({ input }: { input: React.MutableRefObject<WalkInput> }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const origin = useRef<{ id: number; cx: number; cy: number } | null>(null)

  const update = (clientX: number, clientY: number) => {
    const o = origin.current
    if (!o) return
    let dx = clientX - o.cx
    let dy = clientY - o.cy
    const d = Math.hypot(dx, dy)
    if (d > MAX) {
      dx = (dx / d) * MAX
      dy = (dy / d) * MAX
    }
    setKnob({ x: dx, y: dy })
    // zona morta pequena para não "escorregar" ao tocar
    const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v)
    input.current = { x: dead(dx / MAX), y: dead(-dy / MAX) }
  }

  const release = () => {
    origin.current = null
    setKnob({ x: 0, y: 0 })
    input.current = { x: 0, y: 0 }
  }

  return (
    <div className="pointer-events-none absolute bottom-3 left-0 right-0 flex flex-col items-center gap-1.5" data-testid="walk-pad-wrap">
      <div
        className="pointer-events-auto relative touch-none select-none rounded-full border border-border bg-panel/70 shadow-lg backdrop-blur"
        style={{ width: PAD, height: PAD }}
        data-testid="walk-pad"
        aria-label="Controle para caminhar: arraste para cima para andar, para os lados para virar"
        role="application"
        onPointerDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          origin.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
          e.currentTarget.setPointerCapture?.(e.pointerId)
          update(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (origin.current?.id !== e.pointerId) return
          e.preventDefault()
          update(e.clientX, e.clientY)
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <span className="absolute left-1/2 top-1.5 -translate-x-1/2 text-[10px] text-muted">▲</span>
        <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] text-muted">▼</span>
        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted">↺</span>
        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted">↻</span>
        <div
          className="absolute rounded-full bg-accent/90 shadow"
          style={{ width: KNOB, height: KNOB, left: (PAD - KNOB) / 2 + knob.x, top: (PAD - KNOB) / 2 + knob.y }}
        />
      </div>
      <span className="rounded bg-panel/80 px-2 py-0.5 text-[11px] text-muted backdrop-blur">Arraste para andar · um dedo na tela olha em volta</span>
    </div>
  )
}
