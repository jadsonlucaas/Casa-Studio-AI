import { Arc, Arrow, Circle, Group, Line, Rect, Text } from 'react-konva'
import type Konva from 'konva'
import { isProvisional, type Opening, type Project, type Room, type Wall } from '../../domain/schema'
import { openingSpans, polygonArea, polygonCentroid, polygonPerimeter, wallAngleDeg, wallLength, wallPlanSegments, distance } from '../../domain/geometry'
import { blindexLeaves } from '../../domain/blindex'
import { formatArea, formatLength } from '../../domain/units'
import { COLORS } from './constants'
import { hexToRgba } from './ItemShape2D'

export function RoomShape({
  room,
  px,
  dark,
  selected,
  unit,
  showDims,
  listening,
  onSelect,
  onTouchSelect,
  onContext,
}: {
  room: Room
  px: number
  dark: boolean
  selected: boolean
  unit: Project['settings']['unit']
  showDims: boolean
  listening: boolean
  onSelect: (e: Konva.KonvaEventObject<MouseEvent>) => void
  /** Toque: registra o ambiente como alvo do toque (a seleção acontece ao soltar sem arrastar). */
  onTouchSelect?: () => void
  onContext: (e: Konva.KonvaEventObject<PointerEvent>) => void
}) {
  const pts = room.polygon.flatMap((p) => [p.x, p.y])
  const c = polygonCentroid(room.polygon)
  const area = polygonArea(room.polygon)
  const per = polygonPerimeter(room.polygon)
  const fs = 12 * px
  const prov = isProvisional(room)
  const textColor = dark ? '#e5e7eb' : '#374151'
  return (
    <Group id={`room-${room.id}`} visible={room.visible}>
      <Line
        points={pts}
        closed
        fill={hexToRgba(room.floorFinish.color, dark ? 0.18 : 0.35)}
        stroke={selected ? COLORS.selected : 'transparent'}
        strokeWidth={selected ? 2 : 0}
        strokeScaleEnabled={false}
        dash={prov ? [4, 4] : undefined}
        listening={listening}
        onMouseDown={onSelect}
        onTouchStart={onTouchSelect}
        onContextMenu={onContext}
      />
      <Text
        text={`${room.name}\n${formatArea(area)}\nPerímetro ${formatLength(per, unit)}`}
        x={c.x - 80 * px}
        y={c.y - fs * 2}
        width={160 * px}
        align="center"
        fontSize={fs}
        lineHeight={1.3}
        fill={textColor}
        fontStyle="bold"
        listening={false}
        opacity={0.85}
      />
      {showDims &&
        room.polygon.map((p, i) => {
          const q = room.polygon[(i + 1) % room.polygon.length]
          const L = distance(p, q)
          if (L < 0.3) return null
          const mx = (p.x + q.x) / 2
          const my = (p.y + q.y) / 2
          // desloca para dentro do ambiente
          const dx = c.x - mx
          const dy = c.y - my
          const dl = Math.hypot(dx, dy) || 1
          const off = 16 * px
          const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI
          const rot = ang > 90 || ang <= -90 ? ang + 180 : ang
          return (
            <Text
              key={i}
              text={formatLength(L, unit)}
              x={mx + (dx / dl) * off}
              y={my + (dy / dl) * off}
              offsetX={30 * px}
              offsetY={fs / 2}
              width={60 * px}
              align="center"
              fontSize={fs * 0.95}
              rotation={rot}
              fill={dark ? COLORS.dimensionDark : COLORS.dimension}
              listening={false}
            />
          )
        })}
    </Group>
  )
}

export function WallShape({
  wall,
  openings,
  px,
  dark,
  selected,
  selectedOpeningIds,
  unit,
  draggable,
  openingDraggable,
  listening,
  onSelect,
  onSelectOpening,
  onTouchSelect,
  onTouchSelectOpening,
  onContext,
  onDragStart,
  onDragEnd,
  onOpeningDragStart,
  onOpeningDragMove,
  onOpeningDragEnd,
}: {
  wall: Wall
  openings: Opening[]
  px: number
  dark: boolean
  selected: boolean
  selectedOpeningIds: Set<string>
  unit: Project['settings']['unit']
  draggable: boolean
  openingDraggable: (o: Opening) => boolean
  listening: boolean
  onSelect: (e: Konva.KonvaEventObject<MouseEvent>) => void
  onSelectOpening: (o: Opening, e: Konva.KonvaEventObject<MouseEvent>) => void
  onTouchSelect?: () => void
  onTouchSelectOpening?: (o: Opening) => void
  onContext: (e: Konva.KonvaEventObject<PointerEvent>, target: { type: 'wall' | 'opening'; id: string }) => void
  onDragStart: () => void
  onDragEnd: (dx: number, dy: number) => void
  onOpeningDragStart: (o: Opening) => void
  onOpeningDragMove: (o: Opening, node: Konva.Group) => void
  onOpeningDragEnd: (o: Opening) => void
}) {
  const L = wallLength(wall)
  const t = wall.thickness
  const ang = wallAngleDeg(wall)
  const prov = isProvisional(wall)
  const planned = wall.status === 'planejado'
  const fill = selected ? COLORS.selected : dark ? COLORS.wallFillDark : wall.partition ? '#6b7280' : COLORS.wallFill
  const segs = wallPlanSegments(wall, openings)
  const spans = openingSpans(wall, openings)
  const lineColor = dark ? '#d1d5db' : '#1f2937'
  const fs = 11 * px
  return (
    <Group
      id={`wall-${wall.id}`}
      x={wall.start.x}
      y={wall.start.y}
      rotation={ang}
      visible={wall.visible}
      draggable={draggable}
      listening={listening}
      onDragStart={(e) => {
        if (e.target !== e.currentTarget) return
        onDragStart()
      }}
      onDragEnd={(e) => {
        if (e.target !== e.currentTarget) return
        const n = e.currentTarget
        const dx = n.x() - wall.start.x
        const dy = n.y() - wall.start.y
        n.position({ x: wall.start.x, y: wall.start.y })
        onDragEnd(dx, dy)
      }}
    >
      {segs.map(([u0, u1], i) => (
        <Rect
          key={i}
          x={u0}
          y={-t / 2}
          width={u1 - u0}
          height={t}
          fill={planned ? hexToRgba('#2563eb', 0.35) : fill}
          opacity={prov && !selected ? 0.82 : 1}
          stroke={prov ? COLORS.provisional : lineColor}
          strokeWidth={prov ? 1 : 0.5}
          dash={prov ? [5, 3] : undefined}
          strokeScaleEnabled={false}
          onMouseDown={onSelect}
          onTouchStart={onTouchSelect}
          onContextMenu={(e) => onContext(e, { type: 'wall', id: wall.id })}
          hitStrokeWidth={6}
        />
      ))}
      {spans.map((s) => {
        const o = s.opening
        const w = s.u1 - s.u0
        const sel = selectedOpeningIds.has(o.id)
        const col = sel ? COLORS.selected : isProvisional(o) ? COLORS.provisional : o.status === 'planejado' ? COLORS.planned : lineColor
        const side = o.swing === 'left' ? -1 : 1
        const baseY = (side * t) / 2
        return (
          <Group
            key={o.id}
            id={`opening-${o.id}`}
            x={o.offset}
            y={0}
            draggable={openingDraggable(o)}
            onDragStart={(e) => {
              e.cancelBubble = true
              onOpeningDragStart(o)
            }}
            onDragMove={(e) => {
              e.cancelBubble = true
              onOpeningDragMove(o, e.currentTarget as Konva.Group)
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true
              onOpeningDragEnd(o)
            }}
            onMouseDown={(e) => onSelectOpening(o, e)}
            onTouchStart={() => onTouchSelectOpening?.(o)}
            onContextMenu={(e) => onContext(e, { type: 'opening', id: o.id })}
          >
            {/* área clicável do vão */}
            <Rect x={-w / 2} y={-t / 2 - 0.02} width={w} height={t + 0.04} fill={dark ? '#12161a' : '#fbfbfa'} opacity={0.98} />
            {o.blindex && <BlindexPlan2D o={o} mode={o.blindex} w={w} t={t} col={col} sel={sel} side={side} />}
            {o.kind === 'door' && !o.blindex && (
              <>
                <Line points={[(o.hinge === 'start' ? -w / 2 : w / 2), baseY, (o.hinge === 'start' ? -w / 2 : w / 2), baseY + side * w]} stroke={col} strokeWidth={2} strokeScaleEnabled={false} />
                <Arc
                  x={o.hinge === 'start' ? -w / 2 : w / 2}
                  y={baseY}
                  innerRadius={w}
                  outerRadius={w}
                  angle={90}
                  rotation={o.hinge === 'start' ? (side < 0 ? -90 : 0) : side < 0 ? 180 : 90}
                  stroke={col}
                  strokeWidth={1}
                  dash={[4, 3]}
                  strokeScaleEnabled={false}
                  listening={false}
                />
                <Rect x={-w / 2} y={-t / 2} width={w} height={t} stroke={col} strokeWidth={1} strokeScaleEnabled={false} />
              </>
            )}
            {o.kind === 'window' && !o.blindex && (
              <>
                <Rect x={-w / 2} y={-t / 2} width={w} height={t} fill={hexToRgba('#bcd9e6', 0.6)} stroke={col} strokeWidth={1.25} strokeScaleEnabled={false} />
                <Line points={[-w / 2, 0, w / 2, 0]} stroke={col} strokeWidth={1} strokeScaleEnabled={false} />
              </>
            )}
            {o.kind === 'opening' && (
              <>
                <Line points={[-w / 2, -t / 2, -w / 2, t / 2]} stroke={col} strokeWidth={1.5} strokeScaleEnabled={false} />
                <Line points={[w / 2, -t / 2, w / 2, t / 2]} stroke={col} strokeWidth={1.5} strokeScaleEnabled={false} />
                <Line points={[-w / 2, 0, w / 2, 0]} stroke={col} strokeWidth={1} dash={[4, 4]} strokeScaleEnabled={false} />
              </>
            )}
            {sel && (
              <Text
                text={`${o.name}: ${formatLength(o.width, unit)}`}
                x={-60 * px}
                y={t / 2 + 4 * px}
                width={120 * px}
                align="center"
                fontSize={fs}
                fill={COLORS.selected}
                listening={false}
              />
            )}
          </Group>
        )
      })}
      {selected && (
        <Text
          text={`${formatLength(L, unit)} · esp. ${formatLength(t, unit)}`}
          x={L / 2 - 90 * px}
          y={-t / 2 - fs * 1.6}
          width={180 * px}
          align="center"
          fontSize={fs}
          fill={COLORS.selected}
          listening={false}
        />
      )}
    </Group>
  )
}

export function Handle({
  x,
  y,
  px,
  onDragStart,
  onDragMove,
  onDragEnd,
  testId,
}: {
  x: number
  y: number
  px: number
  onDragStart: () => void
  onDragMove: (node: Konva.Circle) => void
  onDragEnd: () => void
  testId?: string
}) {
  return (
    <Circle
      name={testId}
      x={x}
      y={y}
      radius={6 * px}
      fill="#ffffff"
      stroke={COLORS.selected}
      strokeWidth={2}
      strokeScaleEnabled={false}
      draggable
      onMouseDown={(e) => (e.cancelBubble = true)}
      onDragStart={(e) => {
        e.cancelBubble = true
        onDragStart()
      }}
      onDragMove={(e) => {
        e.cancelBubble = true
        onDragMove(e.target as Konva.Circle)
      }}
      onDragEnd={(e) => {
        e.cancelBubble = true
        onDragEnd()
      }}
    />
  )
}

const GLASS_2D = '#4fa3b8'

/** Planta de porta/janela de blindex: folhas de vidro finas; de abrir com arco, de correr com setas. */
function BlindexPlan2D({ o, mode, w, t, col, sel, side }: { o: Opening; mode: NonNullable<Opening['blindex']>; w: number; t: number; col: string; sel: boolean; side: number }) {
  const glass = sel ? col : GLASS_2D
  const leaves = blindexLeaves(o, mode, w)
  const z = (lz: number) => (mode === 'correr' ? Math.sign(lz) * Math.min(t / 4, 0.03) : 0)
  const baseY = (side * t) / 2
  return (
    <>
      <Rect x={-w / 2} y={-t / 2} width={w} height={t} stroke={col} strokeWidth={0.75} fill={hexToRgba('#bcd9e6', 0.35)} strokeScaleEnabled={false} listening={false} />
      {mode !== 'abrir' &&
        leaves.map((l, i) => <Line key={i} points={[l.u - l.width / 2, z(l.z), l.u + l.width / 2, z(l.z)]} stroke={glass} strokeWidth={2.5} strokeScaleEnabled={false} listening={false} />)}
      {mode === 'abrir' &&
        leaves.map((l, i) => {
          // Pivô na borda inicial (esquerda) ou final (direita) da folha.
          const atStart = (l.pivot ?? l.u - 1) < l.u
          const hx = atStart ? l.u - l.width / 2 : l.u + l.width / 2
          if (o.kind !== 'door') return <Line key={i} points={[l.u - l.width / 2, 0, l.u + l.width / 2, 0]} stroke={glass} strokeWidth={2.5} strokeScaleEnabled={false} listening={false} />
          return (
            <Group key={i} listening={false}>
              <Line points={[hx, baseY, hx, baseY + side * l.width]} stroke={glass} strokeWidth={2.5} strokeScaleEnabled={false} />
              <Arc
                x={hx}
                y={baseY}
                innerRadius={l.width}
                outerRadius={l.width}
                angle={90}
                rotation={atStart ? (side < 0 ? -90 : 0) : side < 0 ? 180 : 90}
                stroke={col}
                strokeWidth={1}
                dash={[4, 3]}
                strokeScaleEnabled={false}
              />
            </Group>
          )
        })}
      {mode === 'correr' &&
        leaves.map((l, i) => {
          if (!l.slide) return null
          const a = Math.min(0.12, l.width / 3)
          const y = (l.z < 0 ? -1 : 1) * (t / 2 + 0.06)
          return (
            <Arrow
              key={`a${i}`}
              points={[l.u - l.slide * a, y, l.u + l.slide * a, y]}
              pointerLength={0.04}
              pointerWidth={0.04}
              stroke={glass}
              fill={glass}
              strokeWidth={1}
              strokeScaleEnabled={false}
              listening={false}
            />
          )
        })}
    </>
  )
}
