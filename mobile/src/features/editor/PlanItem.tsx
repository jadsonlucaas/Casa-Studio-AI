import { memo, type ReactNode } from 'react'
import { Circle, Ellipse, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg'
import { shapeOf } from '@shared/domain/catalog'
import { itemFootprintDepth, itemLocalFootprint } from '@shared/domain/geometry'
import { isProvisional, type Item } from '@shared/domain/schema'
import type { ColorScheme } from '@/theme'
import { hexToRgba } from '@/utils/color'

interface Props {
  item: Item
  /** pixels por metro (para converter espessuras e fontes) */
  scale: number
  colors: ColorScheme
  selected: boolean
}

/** Símbolo do item na planta (mesma lógica de desenho da web, em SVG nativo). */
export const PlanItem = memo(function PlanItem({ item, scale, colors, selected }: Props) {
  const px = 1 / scale
  const shape = shapeOf(item.catalogId)
  const w = item.width
  const D = itemFootprintDepth(item)
  const prov = isProvisional(item)
  const planned = item.status === 'planejado'
  const stroke = selected ? colors.selection : planned ? colors.planned : prov ? colors.provisional : colors.ink
  const overhead = item.elevation >= 0.3 && item.kind !== 'lighting'
  const dash = overhead ? [2 * px, 4 * px] : planned ? [6 * px, 3 * px] : prov ? [3 * px, 3 * px] : undefined
  const sw = (selected ? 2.2 : 1.25) * px
  const fill = hexToRgba(item.finish.color, item.kind === 'lighting' ? 0.15 : 0.55)
  const common = { stroke, strokeWidth: sw, strokeDasharray: dash, fill }
  const thin = { stroke, strokeWidth: 0.75 * px, fill: 'none' as const }
  const fp = itemLocalFootprint(item)
  const pts = fp.map((p) => `${p.x},${p.y}`).join(' ')
  const parts: ReactNode[] = []

  switch (shape) {
    case 'sofa': {
      parts.push(<Polygon key="body" points={pts} {...common} />)
      const back = Math.min(0.22, item.depth * 0.25)
      const arm = item.sofa?.armWidth ?? 0.2
      parts.push(<Line key="back" x1={-w / 2} y1={-D / 2 + back} x2={w / 2} y2={-D / 2 + back} {...thin} />)
      parts.push(<Line key="arm" x1={-w / 2 + arm} y1={-D / 2 + back} x2={-w / 2 + arm} y2={-D / 2 + item.depth} {...thin} />)
      if (item.sofa?.sofaType === 'retratil' && item.sofa.retractState !== 'fechado') {
        const y = -D / 2 + item.sofa.closedDepth
        parts.push(<Line key="ext" x1={-w / 2 + arm} y1={y} x2={w / 2 - arm} y2={y} {...thin} strokeDasharray={[4 * px, 3 * px]} />)
      }
      const seats = item.sofa?.seats ?? 3
      for (let i = 1; i < seats; i++) {
        const x = -w / 2 + arm + ((w - 2 * arm) * i) / seats
        parts.push(
          <Line
            key={`s${i}`}
            x1={x}
            y1={-D / 2 + back}
            x2={x}
            y2={-D / 2 + Math.min(item.depth, item.sofa?.closedDepth ?? item.depth)}
            {...thin}
            opacity={0.5}
          />,
        )
      }
      break
    }
    case 'table': {
      const r = Math.min(item.cornerRadius, w / 2, D / 2)
      parts.push(<Rect key="t" x={-w / 2} y={-D / 2} width={w} height={D} rx={r} ry={r} {...common} />)
      break
    }
    case 'chair':
      parts.push(<Rect key="c" x={-w / 2} y={-D / 2} width={w} height={D} rx={0.04} ry={0.04} {...common} />)
      parts.push(<Line key="b" x1={-w / 2} y1={-D / 2 + 0.07} x2={w / 2} y2={-D / 2 + 0.07} {...thin} />)
      break
    case 'bed':
      parts.push(<Rect key="b" x={-w / 2} y={-D / 2} width={w} height={D} {...common} />)
      parts.push(<Rect key="p1" x={-w / 2 + 0.08} y={-D / 2 + 0.08} width={w / 2 - 0.12} height={0.3} rx={0.05} {...thin} />)
      parts.push(<Rect key="p2" x={0.04} y={-D / 2 + 0.08} width={w / 2 - 0.12} height={0.3} rx={0.05} {...thin} />)
      break
    case 'lamp':
      parts.push(<Circle key="l" r={Math.max(w, D) / 2} {...common} strokeDasharray={[2 * px, 2 * px]} />)
      parts.push(<Line key="x1" x1={-w / 2} y1={0} x2={w / 2} y2={0} {...thin} />)
      parts.push(<Line key="x2" x1={0} y1={-D / 2} x2={0} y2={D / 2} {...thin} />)
      break
    case 'cylinder':
      parts.push(<Ellipse key="c" rx={w / 2} ry={D / 2} {...common} />)
      break
    case 'toilet':
      parts.push(<Rect key="t" x={-w / 2} y={-D / 2} width={w} height={0.18} {...common} />)
      parts.push(<Ellipse key="b" cx={0} cy={0.09} rx={w / 2} ry={(D - 0.18) / 2} {...common} />)
      break
    case 'basin':
      parts.push(<Rect key="s" x={-w / 2} y={-D / 2} width={w} height={D} rx={0.02} {...common} />)
      parts.push(
        <Rect
          key="bowl"
          x={-w / 2 + 0.015}
          y={-D / 2 + 0.015}
          width={Math.max(0.01, w - 0.03)}
          height={Math.max(0.01, D - 0.03)}
          rx={0.03}
          {...thin}
        />,
      )
      break
    case 'sink':
      parts.push(<Rect key="s" x={-w / 2} y={-D / 2} width={w} height={D} {...common} />)
      parts.push(
        <Rect
          key="bowl"
          x={-Math.min(0.25, w / 4)}
          y={-D / 2 + 0.08}
          width={Math.min(0.5, w / 2)}
          height={Math.max(0.02, D - 0.16)}
          rx={0.04}
          {...thin}
        />,
      )
      break
    case 'cooktop': {
      parts.push(<Rect key="c" x={-w / 2} y={-D / 2} width={w} height={D} {...common} />)
      const burners = [
        [-w / 4, -D / 4],
        [w / 4, -D / 4],
        [-w / 4, D / 4],
        [w / 4, D / 4],
        [0, 0],
      ]
      burners.forEach(([x, y], i) =>
        parts.push(<Circle key={`b${i}`} cx={x} cy={y} r={Math.min(w, D) * (i === 4 ? 0.14 : 0.1)} {...thin} />),
      )
      break
    }
    case 'fridge':
      parts.push(<Rect key="f" x={-w / 2} y={-D / 2} width={w} height={D} {...common} />)
      parts.push(<Line key="x1" x1={-w / 2} y1={-D / 2} x2={w / 2} y2={D / 2} {...thin} opacity={0.5} />)
      parts.push(<Line key="x2" x1={w / 2} y1={-D / 2} x2={-w / 2} y2={D / 2} {...thin} opacity={0.5} />)
      break
    case 'tv':
    case 'mirror':
    case 'headboard':
      parts.push(<Rect key="t" x={-w / 2} y={-D / 2} width={w} height={D} {...common} fill={stroke} />)
      break
    default:
      parts.push(<Rect key="r" x={-w / 2} y={-D / 2} width={w} height={D} {...common} />)
      if (shape === 'cabinet' || shape === 'shelf' || shape === 'stove')
        parts.push(<Line key="front" x1={-w / 2} y1={D / 2 - 0.04} x2={w / 2} y2={D / 2 - 0.04} {...thin} />)
  }

  if (item.kind !== 'lighting' && shape !== 'cylinder') {
    const s = Math.min(0.08, w / 6)
    parts.push(
      <Polygon
        key="front-ind"
        points={`${-s},${D / 2 - s * 1.2} ${s},${D / 2 - s * 1.2} 0,${D / 2 - 0.01}`}
        fill={stroke}
        opacity={0.35}
      />,
    )
  }

  const fs = 11 * px
  const label = item.name.length > 28 ? item.name.slice(0, 26) + '…' : item.name
  const showLabel = w * scale > 56 && D * scale > 18
  return (
    <G transform={`translate(${item.position.x} ${item.position.y}) rotate(${item.rotation})`} opacity={item.visible ? 1 : 0.25}>
      {parts}
      {showLabel && (
        <SvgText x={0} y={fs * 0.35} fontSize={fs} fill={colors.text} textAnchor="middle" fontWeight="500">
          {label}
        </SvgText>
      )}
      {item.locked && <Circle cx={w / 2 - 6 * px} cy={-D / 2 + 6 * px} r={3 * px} fill={colors.textMuted} />}
    </G>
  )
})
