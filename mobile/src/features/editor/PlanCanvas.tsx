import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, G, Line, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg'
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler'
import { itemWallClearances, projectOnWall, wallLength } from '@shared/domain/geometry'
import { isEditable, updateItem, updateOpening, type EntityRef } from '@shared/domain/operations'
import type { Point, Project } from '@shared/domain/schema'
import { snapItemPosition, type Guide } from '@shared/domain/snapping'
import { formatLength } from '@shared/domain/units'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { useTheme, type ColorScheme } from '@/theme'
import { hitTest } from './hitTest'
import { PlanItem } from './PlanItem'
import { RoomShape, WallShape } from './PlanStructure'
import { haptic } from './selectionActions'
import { handleToolTap } from './useDraftTools'
import { fitBounds, gridStep, projectBounds, screenToWorld, zoomAt, type Viewport } from './viewport'

const FINGER_PX = 22

type DragState =
  | { mode: 'pan'; start: Viewport }
  | { mode: 'item'; id: string; startPos: Point; startTouch: Point; moved: boolean }
  | { mode: 'opening'; id: string; moved: boolean }
  | null

/**
 * Planta 2D interativa por toque:
 * - toque seleciona (ou adiciona pontos nas ferramentas de desenho);
 * - arrastar com um dedo move o elemento selecionado ou a planta;
 * - pinça com dois dedos aproxima/afasta e desloca.
 */
export function PlanCanvas() {
  const { colors, dark } = useTheme()
  const project = useProjectStore((s) => s.project)
  const selection = useUIStore((s) => s.selection)
  const tool = useUIStore((s) => s.tool)
  const draft = useUIStore((s) => s.draft)
  const showDims = useUIStore((s) => s.showDimensions)
  const fitNonce = useUIStore((s) => s.fitNonce)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [vp, setVp] = useState<Viewport>({ scale: 100, tx: 0, ty: 0 })
  const [guides, setGuides] = useState<Guide[]>([])
  const vpRef = useRef(vp)
  useLayoutEffect(() => {
    vpRef.current = vp
  }, [vp])
  const drag = useRef<DragState>(null)
  const pinchStart = useRef<{ vp: Viewport; focal: Point } | null>(null)

  // Enquadra ao abrir um projeto, ao mudar o tamanho da área e quando o usuário pede.
  const fitKey = `${fitNonce}|${project?.id}|${size.width}x${size.height}`
  const [lastFit, setLastFit] = useState('')
  if (project && size.width > 0 && fitKey !== lastFit) {
    setLastFit(fitKey)
    setVp(fitBounds(projectBounds(project), size, 28))
  }

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize((s) => (s.width === width && s.height === height ? s : { width, height }))
  }, [])

  /* ------------------------------ Gestos ------------------------------ */
  const handlers = useRef({
    tap: (x: number, y: number) => {
      const p = useProjectStore.getState().project
      if (!p) return
      const v = vpRef.current
      const world = screenToWorld(v, { x, y })
      const ui = useUIStore.getState()
      if (ui.tool !== 'select') {
        handleToolTap(world, FINGER_PX / v.scale)
        return
      }
      const hit = hitTest(p, world, FINGER_PX / v.scale)
      const cur = ui.selection
      if (hit && (!cur || cur.id !== hit.id)) haptic()
      ui.select(hit)
    },
    panBegin: (x: number, y: number) => {
      const p = useProjectStore.getState().project
      const ui = useUIStore.getState()
      const v = vpRef.current
      drag.current = { mode: 'pan', start: v }
      if (!p || ui.tool !== 'select' || !ui.selection) return
      const world = screenToWorld(v, { x, y })
      const hit = hitTest(p, world, FINGER_PX / v.scale)
      const sel = ui.selection
      if (!hit || hit.id !== sel.id || !isEditable(p, sel)) return
      if (sel.type === 'item') {
        const it = p.items.find((i) => i.id === sel.id)
        if (it) drag.current = { mode: 'item', id: it.id, startPos: it.position, startTouch: world, moved: false }
      } else if (sel.type === 'opening') {
        drag.current = { mode: 'opening', id: sel.id, moved: false }
      }
    },
    panUpdate: (x: number, y: number, tx: number, ty: number) => {
      const d = drag.current
      if (!d) return
      if (d.mode === 'pan') {
        setVp({ ...d.start, tx: d.start.tx + tx, ty: d.start.ty + ty })
        return
      }
      const store = useProjectStore.getState()
      const p = store.project
      if (!p) return
      const v = vpRef.current
      const world = screenToWorld(v, { x, y })
      if (!d.moved) {
        store.checkpoint()
        d.moved = true
      }
      if (d.mode === 'item') {
        const it = p.items.find((i) => i.id === d.id)
        if (!it) return
        const proposed = { x: d.startPos.x + (world.x - d.startTouch.x), y: d.startPos.y + (world.y - d.startTouch.y) }
        const res = snapItemPosition(it, proposed, {
          walls: p.walls,
          others: p.items.filter((o) => o.id !== it.id),
          grid: p.settings.gridSize,
          enabled: p.settings.snap,
          tolerance: 12 / v.scale,
        })
        store.apply((proj) => updateItem(proj, it.id, { position: res.position }), { record: false })
        setGuides(res.guides)
      } else {
        const o = p.openings.find((x) => x.id === d.id)
        const w = o && p.walls.find((x) => x.id === o.wallId)
        if (!o || !w) return
        const L = wallLength(w)
        const t = projectOnWall(w, world).t
        const snapped = p.settings.snap ? Math.round(t / p.settings.gridSize) * p.settings.gridSize : t
        const offset = Math.min(Math.max(snapped, o.width / 2), L - o.width / 2)
        store.apply((proj) => updateOpening(proj, o.id, { offset: Math.round(offset * 10000) / 10000 }), { record: false })
      }
    },
    panEnd: () => {
      const d = drag.current
      if (d && d.mode !== 'pan' && d.moved) haptic()
      drag.current = null
      setGuides([])
    },
    pinchBegin: (fx: number, fy: number) => {
      drag.current = null
      pinchStart.current = { vp: vpRef.current, focal: { x: fx, y: fy } }
    },
    pinchUpdate: (scale: number, fx: number, fy: number) => {
      const s = pinchStart.current
      if (!s) return
      const moved = { ...s.vp, tx: s.vp.tx + (fx - s.focal.x), ty: s.vp.ty + (fy - s.focal.y) }
      setVp(zoomAt(moved, { x: fx, y: fy }, scale))
    },
    pinchEnd: () => {
      pinchStart.current = null
    },
  })

  const tap = useTapGesture({ runOnJS: true, maxDistance: 12, onActivate: (e) => handlers.current.tap(e.x, e.y) })
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    minDistance: 6,
    onBegin: (e) => handlers.current.panBegin(e.x, e.y),
    onUpdate: (e) => handlers.current.panUpdate(e.x, e.y, e.translationX, e.translationY),
    onFinalize: () => handlers.current.panEnd(),
  })
  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: (e) => handlers.current.pinchBegin(e.focalX, e.focalY),
    onUpdate: (e) => handlers.current.pinchUpdate(e.scale, e.focalX, e.focalY),
    onFinalize: () => handlers.current.pinchEnd(),
  })
  const moveAndZoom = useSimultaneousGestures(pan, pinch)
  const gesture = useCompetingGestures(tap, moveAndZoom)

  const a11yLabel = project ? `Planta de ${project.name}. Use a lista de elementos para navegar com leitor de tela.` : 'Planta'

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[styles.fill, { backgroundColor: colors.canvas }]}
        onLayout={onLayout}
        accessible
        accessibilityLabel={a11yLabel}
        testID="plan-canvas"
        collapsable={false}
      >
        {project && size.width > 0 && (
          <Svg width={size.width} height={size.height}>
            <Grid vp={vp} size={size} colors={colors} />
            <G transform={`translate(${vp.tx} ${vp.ty}) scale(${vp.scale})`}>
              <PlanContent project={project} selection={selection} scale={vp.scale} colors={colors} dark={dark} showDims={showDims} />
              <Overlays
                project={project}
                selection={selection}
                scale={vp.scale}
                colors={colors}
                guides={guides}
                draft={draft}
                tool={tool}
                showDims={showDims}
              />
            </G>
          </Svg>
        )}
      </View>
    </GestureDetector>
  )
}

/* ------------------------------ Camadas ------------------------------ */

const Grid = memo(function Grid({ vp, size, colors }: { vp: Viewport; size: { width: number; height: number }; colors: ColorScheme }) {
  const step = gridStep(vp.scale, 0.05)
  const major = step < 1 ? 1 : step * 5
  const lines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = []
  const x0 = Math.floor(-vp.tx / vp.scale / step) * step
  const y0 = Math.floor(-vp.ty / vp.scale / step) * step
  const x1 = (size.width - vp.tx) / vp.scale
  const y1 = (size.height - vp.ty) / vp.scale
  for (let x = x0; x <= x1 && lines.length < 400; x += step) {
    const sx = x * vp.scale + vp.tx
    lines.push({ x1: sx, y1: 0, x2: sx, y2: size.height, major: Math.abs(x / major - Math.round(x / major)) < 1e-6 })
  }
  for (let y = y0; y <= y1 && lines.length < 800; y += step) {
    const sy = y * vp.scale + vp.ty
    lines.push({ x1: 0, y1: sy, x2: size.width, y2: sy, major: Math.abs(y / major - Math.round(y / major)) < 1e-6 })
  }
  return (
    <G>
      {lines.map((l, i) => (
        <Line
          key={i}
          x1={l.x1}
          y1={l.y1}
          x2={l.x2}
          y2={l.y2}
          stroke={l.major ? colors.gridMajor : colors.grid}
          strokeWidth={l.major ? 1 : 0.6}
        />
      ))}
    </G>
  )
})

const PlanContent = memo(function PlanContent({
  project,
  selection,
  scale,
  colors,
  dark,
  showDims,
}: {
  project: Project
  selection: EntityRef | null
  scale: number
  colors: ColorScheme
  dark: boolean
  showDims: boolean
}) {
  const unit = project.settings.unit
  const floorItems = project.items.filter((i) => i.elevation < 0.3)
  const upperItems = project.items.filter((i) => i.elevation >= 0.3)
  const common = { scale, colors, dark }
  return (
    <G>
      {project.rooms.map((r) => (
        <RoomShape key={r.id} room={r} selected={selection?.id === r.id} unit={unit} showDims={showDims} {...common} />
      ))}
      {[...floorItems, ...upperItems].map((it) => (
        <PlanItem key={it.id} item={it} scale={scale} colors={colors} selected={selection?.id === it.id} />
      ))}
      {project.walls.map((w) => (
        <WallShape
          key={w.id}
          wall={w}
          openings={project.openings}
          selected={selection?.id === w.id}
          selectedOpeningId={selection?.type === 'opening' ? selection.id : null}
          unit={unit}
          showDims={showDims}
          {...common}
        />
      ))}
    </G>
  )
})

function Overlays({
  project,
  selection,
  scale,
  colors,
  guides,
  draft,
  tool,
  showDims,
}: {
  project: Project
  selection: EntityRef | null
  scale: number
  colors: ColorScheme
  guides: Guide[]
  draft: Point[]
  tool: string
  showDims: boolean
}) {
  const px = 1 / scale
  const unit = project.settings.unit
  const fs = 10.5 * px
  const selItem = selection?.type === 'item' ? project.items.find((i) => i.id === selection.id) : undefined
  const clearances = useMemo(
    () => (selItem && showDims ? itemWallClearances(selItem, project.walls) : []),
    [selItem, project.walls, showDims],
  )
  return (
    <G>
      {project.measurements.map((m) => {
        const sel = selection?.id === m.id
        const mx = (m.a.x + m.b.x) / 2
        const my = (m.a.y + m.b.y) / 2
        const L = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y)
        return (
          <G key={m.id}>
            <Line x1={m.a.x} y1={m.a.y} x2={m.b.x} y2={m.b.y} stroke={colors.measure} strokeWidth={(sel ? 2.4 : 1.4) * px} />
            <Circle cx={m.a.x} cy={m.a.y} r={3 * px} fill={colors.measure} />
            <Circle cx={m.b.x} cy={m.b.y} r={3 * px} fill={colors.measure} />
            <Rect
              x={mx - 30 * px}
              y={my - 9 * px}
              width={60 * px}
              height={16 * px}
              rx={4 * px}
              fill={colors.surface}
              stroke={colors.measure}
              strokeWidth={0.8 * px}
            />
            <SvgText x={mx} y={my + 3 * px} fontSize={fs} fill={colors.measure} textAnchor="middle" fontWeight="600">
              {formatLength(L, unit)}
            </SvgText>
          </G>
        )
      })}
      {clearances.map((c) =>
        c.distance * scale < 18 ? null : (
          <G key={c.dir}>
            <Line
              x1={c.from.x}
              y1={c.from.y}
              x2={c.to.x}
              y2={c.to.y}
              stroke={colors.dimension}
              strokeWidth={1 * px}
              strokeDasharray={[4 * px, 3 * px]}
            />
            <Rect
              x={(c.from.x + c.to.x) / 2 - 24 * px}
              y={(c.from.y + c.to.y) / 2 - 8 * px}
              width={48 * px}
              height={15 * px}
              rx={3 * px}
              fill={colors.surface}
            />
            <SvgText
              x={(c.from.x + c.to.x) / 2}
              y={(c.from.y + c.to.y) / 2 + 3.5 * px}
              fontSize={fs * 0.95}
              fill={colors.dimension}
              textAnchor="middle"
              fontWeight="600"
            >
              {formatLength(c.distance, unit)}
            </SvgText>
          </G>
        ),
      )}
      {guides.map((g, i) =>
        g.orientation === 'v' ? (
          <Line
            key={i}
            x1={g.at}
            y1={g.from - 0.3}
            x2={g.at}
            y2={g.to + 0.3}
            stroke={colors.guide}
            strokeWidth={1 * px}
            strokeDasharray={[5 * px, 4 * px]}
          />
        ) : (
          <Line
            key={i}
            x1={g.from - 0.3}
            y1={g.at}
            x2={g.to + 0.3}
            y2={g.at}
            stroke={colors.guide}
            strokeWidth={1 * px}
            strokeDasharray={[5 * px, 4 * px]}
          />
        ),
      )}
      {draft.length > 0 && (
        <G>
          {tool === 'room' && draft.length >= 3 && (
            <Polygon points={draft.map((p) => `${p.x},${p.y}`).join(' ')} fill={colors.accentSoft} opacity={0.6} />
          )}
          <Polyline
            points={draft.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={colors.accent}
            strokeWidth={2 * px}
            strokeDasharray={[6 * px, 4 * px]}
          />
          {draft.map((p, i) => (
            <Circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={(i === 0 ? 6 : 4.5) * px}
              fill={i === 0 ? colors.accent : colors.surface}
              stroke={colors.accent}
              strokeWidth={2 * px}
            />
          ))}
        </G>
      )}
    </G>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
})
