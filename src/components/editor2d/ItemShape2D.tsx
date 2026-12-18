import { Circle, Ellipse, Group, Line, Rect, Text } from 'react-konva'
import { shapeOf } from '../../domain/catalog'
import { itemFootprintDepth, itemLocalFootprint } from '../../domain/geometry'
import { isProvisional, type Item } from '../../domain/schema'
import { COLORS } from './constants'

/** Desenho simbólico do item (coordenadas locais em metros, centro na origem). */
export function ItemSymbol({ item, px, dark, selected }: { item: Item; px: number; dark: boolean; selected: boolean }) {
  const shape = shapeOf(item.catalogId)
  const w = item.width
  const D = itemFootprintDepth(item)
  const prov = isProvisional(item)
  const planned = item.status === 'planejado'
  const stroke = selected ? COLORS.selected : planned ? COLORS.planned : prov ? COLORS.provisional : dark ? COLORS.existingDark : COLORS.existing
  const dash = planned ? [6, 3] : prov ? [3, 3] : undefined
  const overhead = item.elevation >= 0.3 && item.kind !== 'lighting'
  const sw = selected ? 2 : 1.25
  const fill = hexToRgba(item.finish.color, item.kind === 'lighting' ? 0.15 : 0.55)
  const common = { stroke, strokeWidth: sw, strokeScaleEnabled: false, dash: overhead ? [2, 4] : dash, perfectDrawEnabled: false }
  const thin = { stroke, strokeWidth: 0.75, strokeScaleEnabled: false, listening: false, perfectDrawEnabled: false }
  const fp = itemLocalFootprint(item)
  const pts = fp.flatMap((p) => [p.x, p.y])

  const parts: React.ReactNode[] = []
  switch (shape) {
    case 'sofa': {
      parts.push(<Line key="body" points={pts} closed fill={fill} {...common} />)
      const back = Math.min(0.22, item.depth * 0.25)
      const arm = item.sofa?.armWidth ?? 0.2
      parts.push(<Line key="back" points={[-w / 2, -D / 2 + back, w / 2, -D / 2 + back]} {...thin} />)
      parts.push(<Line key="armL" points={[-w / 2 + arm, -D / 2 + back, -w / 2 + arm, -D / 2 + item.depth]} {...thin} />)
      if (item.sofa?.sofaType === 'retratil' && item.sofa.retractState !== 'fechado') {
        parts.push(<Line key="ext" points={[-w / 2 + arm, -D / 2 + item.sofa.closedDepth, w / 2 - arm, -D / 2 + item.sofa.closedDepth]} {...thin} dash={[4, 3]} />)
      }
      const seats = item.sofa?.seats ?? 3
      for (let i = 1; i < seats; i++) {
        const x = -w / 2 + arm + ((w - 2 * arm) * i) / seats
        parts.push(<Line key={`s${i}`} points={[x, -D / 2 + back, x, -D / 2 + Math.min(item.depth, item.sofa?.closedDepth ?? item.depth)]} {...thin} opacity={0.5} />)
      }
      break
    }
    case 'table':
      parts.push(<Rect key="t" x={-w / 2} y={-D / 2} width={w} height={D} cornerRadius={Math.min(item.cornerRadius, w / 2, D / 2)} fill={fill} {...common} />)
      break
    case 'chair':
      parts.push(<Rect key="c" x={-w / 2} y={-D / 2} width={w} height={D} cornerRadius={0.04} fill={fill} {...common} />)
      parts.push(<Line key="b" points={[-w / 2, -D / 2 + 0.07, w / 2, -D / 2 + 0.07]} {...thin} />)
      break
    case 'bed':
      parts.push(<Rect key="b" x={-w / 2} y={-D / 2} width={w} height={D} fill={fill} {...common} />)
      parts.push(<Rect key="p1" x={-w / 2 + 0.08} y={-D / 2 + 0.08} width={w / 2 - 0.12} height={0.3} cornerRadius={0.05} {...thin} />)
      parts.push(<Rect key="p2" x={0.04} y={-D / 2 + 0.08} width={w / 2 - 0.12} height={0.3} cornerRadius={0.05} {...thin} />)
      break
    case 'lamp':
      parts.push(<Circle key="l" radius={Math.max(w, D) / 2} fill={fill} {...common} dash={[2, 2]} />)
      parts.push(<Line key="x1" points={[-w / 2, 0, w / 2, 0]} {...thin} />)
      parts.push(<Line key="x2" points={[0, -D / 2, 0, D / 2]} {...thin} />)
      break
    case 'cylinder':
      parts.push(<Ellipse key="c" radiusX={w / 2} radiusY={D / 2} fill={fill} {...common} />)
      break
    case 'toilet':
      parts.push(<Rect key="t" x={-w / 2} y={-D / 2} width={w} height={0.18} fill={fill} {...common} />)
      parts.push(<Ellipse key="b" x={0} y={0.09} radiusX={w / 2} radiusY={(D - 0.18) / 2} fill={fill} {...common} />)
      break
    case 'sink':
      parts.push(<Rect key="s" x={-w / 2} y={-D / 2} width={w} height={D} fill={fill} {...common} />)
      parts.push(<Rect key="bowl" x={-Math.min(0.25, w / 4)} y={-D / 2 + 0.08} width={Math.min(0.5, w / 2)} height={D - 0.16} cornerRadius={0.04} {...thin} />)
      break
    case 'basin': {
      const r = 0.015
      parts.push(<Rect key="s" x={-w / 2} y={-D / 2} width={w} height={D} cornerRadius={0.02} fill={fill} {...common} />)
      parts.push(<Rect key="bowl" x={-w / 2 + r} y={-D / 2 + r} width={Math.max(0.01, w - 2 * r)} height={Math.max(0.01, D - 2 * r)} cornerRadius={0.03} {...thin} />)
      parts.push(<Circle key="drain" radius={0.035} {...thin} />)
      parts.push(<Circle key="tap" y={-D / 2 - 0.035} radius={0.025} fill={stroke} opacity={0.6} listening={false} />)
      break
    }
    case 'cooktop': {
      parts.push(<Rect key="c" x={-w / 2} y={-D / 2} width={w} height={D} fill={fill} {...common} />)
      const burners = [
        [-w / 4, -D / 4],
        [w / 4, -D / 4],
        [-w / 4, D / 4],
        [w / 4, D / 4],
        [0, 0],
      ]
      burners.forEach(([x, y], i) => parts.push(<Circle key={`b${i}`} x={x} y={y} radius={Math.min(w, D) * (i === 4 ? 0.14 : 0.1)} {...thin} />))
      break
    }
    case 'fridge':
      parts.push(<Rect key="f" x={-w / 2} y={-D / 2} width={w} height={D} fill={fill} {...common} />)
      parts.push(<Line key="x1" points={[-w / 2, -D / 2, w / 2, D / 2]} {...thin} opacity={0.5} />)
      parts.push(<Line key="x2" points={[w / 2, -D / 2, -w / 2, D / 2]} {...thin} opacity={0.5} />)
      break
    case 'tv':
    case 'mirror':
    case 'headboard':
      parts.push(<Rect key="t" x={-w / 2} y={-D / 2} width={w} height={D} fill={stroke} {...common} />)
      break
    default:
      if (item.counter?.layout === 'L') parts.push(<Line key="r" points={pts} closed fill={fill} {...common} />)
      else parts.push(<Rect key="r" x={-w / 2} y={-D / 2} width={w} height={D} fill={fill} {...common} />)
      if (shape === 'cabinet' || shape === 'shelf' || shape === 'stove') parts.push(<Line key="front" points={[-w / 2, D / 2 - 0.04, w / 2, D / 2 - 0.04]} {...thin} />)
  }

  // Indicador de frente (pequeno triângulo) para orientação
  if (item.kind !== 'lighting' && shape !== 'cylinder') {
    const s = Math.min(0.08, w / 6)
    parts.push(<Line key="front-ind" points={[-s, D / 2 - s * 1.2, s, D / 2 - s * 1.2, 0, D / 2 - 0.01]} closed fill={stroke} opacity={0.35} listening={false} />)
  }

  const fontSize = 11 * px
  const label = item.name.length > 28 ? item.name.slice(0, 26) + '…' : item.name
  const showLabel = w / px > 46 && D / px > 18
  return (
    <Group>
      {parts}
      {showLabel && (
        <Text
          text={label}
          x={-w / 2}
          y={-fontSize / 2}
          width={w}
          align="center"
          fontSize={fontSize}
          fill={dark ? '#f3f4f6' : '#111827'}
          listening={false}
          rotation={0}
          wrap="none"
          ellipsis
        />
      )}
      {item.locked && <Text text="🔒" x={w / 2 - 14 * px} y={-D / 2 + 2 * px} fontSize={10 * px} listening={false} />}
    </Group>
  )
}

export function hexToRgba(hex: string, a: number) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
