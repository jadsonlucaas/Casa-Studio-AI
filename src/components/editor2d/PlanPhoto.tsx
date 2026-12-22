/** Fotografa a planta 2D inteira (paredes, móveis e medidas), sem grade, seleção nem ferramentas. */
import { useEffect, useMemo, useRef } from 'react'
import type Konva from 'konva'
import { Circle, Group, Layer, Line, Rect, Stage, Text } from 'react-konva'
import { distance } from '../../domain/geometry'
import { planBounds } from '../../domain/photoShots'
import type { Project } from '../../domain/schema'
import { formatLength } from '../../domain/units'
import { COLORS } from './constants'
import { ItemSymbol } from './ItemShape2D'
import { RoomShape, WallShape } from './Structure2D'

const MARGIN = 40
const NONE = new Set<string>()
const noop = () => {}

export function PlanPhoto({ project, onPhoto, onError }: { project: Project; onPhoto: (blob: Blob) => void; onError: () => void }) {
  const stageRef = useRef<Konva.Stage>(null)
  const frame = useMemo(() => {
    const b = planBounds(project)
    if (!b) return null
    const longest = Math.max(b.maxX - b.minX, b.maxY - b.minY, 0.5)
    // Lado maior com cerca de 1000 px; casas grandes ganham mais espaço para os textos não se sobreporem.
    const scale = Math.max(70, Math.min(160, 1000 / longest))
    const w = (b.maxX - b.minX) * scale + 2 * MARGIN
    const h = (b.maxY - b.minY) * scale + 2 * MARGIN
    // Nitidez em dobro, sem passar do tamanho de imagem que o iPhone aceita.
    return { w, h, scale, x: MARGIN - b.minX * scale, y: MARGIN - b.minY * scale, ratio: Math.min(2, 4000 / Math.max(w, h)) }
  }, [project])

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(() => {
      try {
        stageRef.current!.toCanvas({ pixelRatio: frame!.ratio }).toBlob((blob) => {
          if (!cancelled) (blob ? onPhoto : onError)(blob!)
        }, 'image/png')
      } catch {
        if (!cancelled) onError()
      }
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [frame, onPhoto, onError])

  if (!frame) return null
  const px = 1 / frame.scale
  const { unit, showDimensions } = project.settings
  const fs = 11 * px
  return (
    <Stage ref={stageRef} width={frame.w} height={frame.h} listening={false}>
      <Layer>
        <Rect width={frame.w} height={frame.h} fill="#ffffff" />
        <Group x={frame.x} y={frame.y} scaleX={frame.scale} scaleY={frame.scale}>
          {project.rooms.map((r) => (
            <RoomShape key={r.id} room={r} px={px} dark={false} unit={unit} selected={false} showDims={showDimensions} listening={false} onSelect={noop} onContext={noop} />
          ))}
          {project.walls.map((w) => (
            <WallShape
              key={w.id}
              wall={w}
              openings={project.openings.filter((o) => o.wallId === w.id && o.visible)}
              px={px}
              dark={false}
              unit={unit}
              selected={false}
              selectedOpeningIds={NONE}
              listening={false}
              draggable={false}
              openingDraggable={() => false}
              onSelect={noop}
              onSelectOpening={noop}
              onContext={noop}
              onDragStart={noop}
              onDragEnd={noop}
              onOpeningDragStart={noop}
              onOpeningDragMove={noop}
              onOpeningDragEnd={noop}
            />
          ))}
          {project.items
            .filter((i) => i.visible)
            .sort((a, b) => a.elevation - b.elevation)
            .map((i) => (
              <Group key={i.id} x={i.position.x} y={i.position.y} rotation={i.rotation}>
                <ItemSymbol item={{ ...i, locked: false }} px={px} dark={false} selected={false} />
              </Group>
            ))}
          {project.measurements.map((m) => {
            const x = (m.a.x + m.b.x) / 2
            const y = (m.a.y + m.b.y) / 2
            return (
              <Group key={m.id}>
                <Line points={[m.a.x, m.a.y, m.b.x, m.b.y]} stroke={COLORS.measure} strokeWidth={1.5} strokeScaleEnabled={false} />
                <Circle x={m.a.x} y={m.a.y} radius={3 * px} fill={COLORS.measure} />
                <Circle x={m.b.x} y={m.b.y} radius={3 * px} fill={COLORS.measure} />
                <Rect x={x - 34 * px} y={y - fs} width={68 * px} height={fs * 2} fill={COLORS.measure} cornerRadius={4 * px} />
                <Text text={formatLength(distance(m.a, m.b), unit)} x={x - 34 * px} y={y - fs / 2} width={68 * px} align="center" fontSize={fs} fill="#fff" />
              </Group>
            )
          })}
        </Group>
      </Layer>
    </Stage>
  )
}
