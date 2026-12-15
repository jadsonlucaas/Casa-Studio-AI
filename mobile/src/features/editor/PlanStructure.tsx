import { memo } from 'react'
import { G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg'
import {
  distance,
  openingSpans,
  polygonArea,
  polygonCentroid,
  polygonPerimeter,
  wallAngleDeg,
  wallLength,
  wallPlanSegments,
} from '@shared/domain/geometry'
import { isProvisional, type Opening, type Project, type Room, type Unit, type Wall } from '@shared/domain/schema'
import { formatArea, formatLength } from '@shared/domain/units'
import type { ColorScheme } from '@/theme'
import { hexToRgba } from '@/utils/color'

interface Common {
  scale: number
  colors: ColorScheme
  dark: boolean
}

export const RoomShape = memo(function RoomShape({
  room,
  selected,
  unit,
  showDims,
  scale,
  colors,
  dark,
}: Common & { room: Room; selected: boolean; unit: Unit; showDims: boolean }) {
  if (!room.visible) return null
  const px = 1 / scale
  const pts = room.polygon.map((p) => `${p.x},${p.y}`).join(' ')
  const c = polygonCentroid(room.polygon)
  const fs = 12 * px
  const prov = isProvisional(room)
  const b = room.polygon.reduce((acc, q) => ({ w: Math.max(acc.w, Math.abs(q.x - c.x)), h: Math.max(acc.h, Math.abs(q.y - c.y)) }), {
    w: 0,
    h: 0,
  })
  const showLabel = b.w * 2 * scale > 70 && b.h * 2 * scale > 50
  return (
    <G>
      <Polygon
        points={pts}
        fill={hexToRgba(room.floorFinish.color, dark ? 0.18 : 0.35)}
        stroke={selected ? colors.selection : prov ? hexToRgba(colors.provisional, 0.5) : 'none'}
        strokeWidth={(selected ? 2.2 : 1) * px}
        strokeDasharray={prov && !selected ? [4 * px, 4 * px] : undefined}
      />
      {showLabel && (
        <G opacity={0.9}>
          <SvgText x={c.x} y={c.y - fs * 0.9} fontSize={fs} fontWeight="700" fill={colors.text} textAnchor="middle">
            {room.name}
          </SvgText>
          <SvgText x={c.x} y={c.y + fs * 0.5} fontSize={fs * 0.95} fill={colors.textMuted} textAnchor="middle">
            {formatArea(polygonArea(room.polygon))}
          </SvgText>
          <SvgText x={c.x} y={c.y + fs * 1.8} fontSize={fs * 0.85} fill={colors.textMuted} textAnchor="middle">
            {`Perímetro ${formatLength(polygonPerimeter(room.polygon), unit)}`}
          </SvgText>
        </G>
      )}
      {showDims &&
        room.polygon.map((p, i) => {
          const q = room.polygon[(i + 1) % room.polygon.length]
          const L = distance(p, q)
          if (L * scale < 48) return null
          const mx = (p.x + q.x) / 2
          const my = (p.y + q.y) / 2
          const dx = c.x - mx
          const dy = c.y - my
          const dl = Math.hypot(dx, dy) || 1
          const off = 14 * px
          const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI
          const rot = ang > 90 || ang <= -90 ? ang + 180 : ang
          const x = mx + (dx / dl) * off
          const y = my + (dy / dl) * off
          return (
            <SvgText
              key={i}
              x={x}
              y={y}
              fontSize={fs * 0.92}
              fill={colors.dimension}
              textAnchor="middle"
              fontWeight="600"
              transform={`rotate(${rot} ${x} ${y})`}
            >
              {formatLength(L, unit)}
            </SvgText>
          )
        })}
    </G>
  )
})

export const WallShape = memo(function WallShape({
  wall,
  openings,
  selected,
  selectedOpeningId,
  unit,
  showDims,
  scale,
  colors,
  dark,
}: Common & { wall: Wall; openings: Opening[]; selected: boolean; selectedOpeningId: string | null; unit: Unit; showDims: boolean }) {
  if (!wall.visible) return null
  const px = 1 / scale
  const L = wallLength(wall)
  const t = wall.thickness
  const ang = wallAngleDeg(wall)
  const prov = isProvisional(wall)
  const planned = wall.status === 'planejado'
  const fill = selected ? colors.selection : planned ? hexToRgba(colors.planned, 0.35) : wall.partition ? colors.wallPartition : colors.wall
  const line = dark ? '#D1D5DB' : '#1F2937'
  const segs = wallPlanSegments(wall, openings)
  const spans = openingSpans(wall, openings)
  const fs = 10.5 * px
  return (
    <G transform={`translate(${wall.start.x} ${wall.start.y}) rotate(${ang})`}>
      {segs.map(([u0, u1], i) => (
        <Rect
          key={i}
          x={u0}
          y={-t / 2}
          width={u1 - u0}
          height={t}
          fill={fill}
          opacity={prov && !selected ? 0.85 : 1}
          stroke={prov ? colors.provisional : line}
          strokeWidth={(prov ? 1 : 0.5) * px}
          strokeDasharray={prov ? [5 * px, 3 * px] : undefined}
        />
      ))}
      {spans.map((s) => {
        const o = s.opening
        const w = s.u1 - s.u0
        const sel = selectedOpeningId === o.id
        const col = sel ? colors.selection : isProvisional(o) ? colors.provisional : o.status === 'planejado' ? colors.planned : line
        const sw = (sel ? 2.2 : 1.2) * px
        if (o.kind === 'window') {
          return (
            <G key={o.id}>
              <Rect x={s.u0} y={-t / 2} width={w} height={t} fill={hexToRgba(colors.planned, 0.08)} stroke={col} strokeWidth={sw} />
              <Line x1={s.u0} y1={0} x2={s.u1} y2={0} stroke={col} strokeWidth={sw} />
            </G>
          )
        }
        if (o.kind === 'opening') {
          return (
            <G key={o.id}>
              <Line x1={s.u0} y1={-t / 2} x2={s.u1} y2={-t / 2} stroke={col} strokeWidth={sw} strokeDasharray={[4 * px, 3 * px]} />
              <Line x1={s.u0} y1={t / 2} x2={s.u1} y2={t / 2} stroke={col} strokeWidth={sw} strokeDasharray={[4 * px, 3 * px]} />
            </G>
          )
        }
        // Porta: folha + arco de abertura
        const side = o.swing === 'left' ? -1 : 1
        const uh = o.hinge === 'start' ? s.u0 : s.u1
        const uo = o.hinge === 'start' ? s.u1 : s.u0
        const hy = (side * t) / 2
        const ly = side * (t / 2 + w)
        const cross = -(ly - hy) * (uo - uh)
        const sweep = cross > 0 ? 1 : 0
        return (
          <G key={o.id}>
            <Rect x={s.u0} y={-t / 2} width={w} height={t} fill="transparent" stroke={col} strokeWidth={0.6 * px} />
            <Line x1={uh} y1={hy} x2={uh} y2={ly} stroke={col} strokeWidth={sw * 1.3} />
            <Path
              d={`M ${uh} ${ly} A ${w} ${w} 0 0 ${sweep} ${uo} ${hy}`}
              stroke={col}
              strokeWidth={0.9 * px}
              fill="none"
              strokeDasharray={[3 * px, 2 * px]}
            />
          </G>
        )
      })}
      {showDims && L * scale > 70 && (
        <SvgText
          x={L / 2}
          y={-t / 2 - 4 * px}
          fontSize={fs}
          fill={colors.textMuted}
          textAnchor="middle"
          transform={Math.abs(ang) > 90 ? `rotate(180 ${L / 2} ${-t / 2 - 4 * px + fs * -0.35})` : undefined}
        >
          {formatLength(L, unit)}
        </SvgText>
      )}
    </G>
  )
})

export function plannedLegend(p: Project) {
  return {
    provisional: [...p.walls, ...p.openings, ...p.rooms, ...p.items].filter(isProvisional).length,
    planned: p.items.filter((i) => i.status === 'planejado').length,
  }
}
