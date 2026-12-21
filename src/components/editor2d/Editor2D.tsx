import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Group, Layer, Line, Rect, Shape, Stage, Text, Transformer, Circle } from 'react-konva'
import Konva from 'konva'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { usePrefsStore } from '../../store/uiStore'
import { COLORS, MAX_ZOOM, MIN_ZOOM, PIXELS_PER_METER } from './constants'
import { ItemSymbol } from './ItemShape2D'
import { Handle, RoomShape, WallShape } from './Structure2D'
import {
  distance,
  itemDistance,
  itemFootprintDepth,
  itemWallClearances,
  itemWorldBounds,
  itemWorldFootprint,
  polygonBounds,
  projectOnWall,
  wallLength,
  wallPolygon,
  polygonDistance,
} from '../../domain/geometry'
import { snapItemPosition, snapPoint, type Guide } from '../../domain/snapping'
import { formatLength } from '../../domain/units'
import { seatBasinPatch } from '../../domain/basin'
import { addMeasurement, addOpening, addRoom, addWall, isEditable, updateItem, updateOpening, updateRoom, updateWall, type EntityRef } from '../../domain/operations'
import { makeOpening, makeRoom, makeWall, nowIso, uid } from '../../domain/factory'
import type { Item, Point, Project } from '../../domain/schema'

interface View {
  x: number
  y: number
  zoom: number
}

declare global {
  interface Window {
    __CASA_2D__?: { worldToClient: (x: number, y: number) => { x: number; y: number }; fit: () => void; getView: () => View }
  }
}

export function Editor2D() {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const checkpoint = useProjectStore((s) => s.checkpoint)
  const tool = useUIStore((s) => s.tool)
  const setTool = useUIStore((s) => s.setTool)
  const openingKind = useUIStore((s) => s.openingKind)
  const selection = useUIStore((s) => s.selection)
  const select = useUIStore((s) => s.select)
  const toggleSelect = useUIStore((s) => s.toggleSelect)
  const setCursor = useUIStore((s) => s.setCursor)
  const setZoom = useUIStore((s) => s.setZoom)
  const openContextMenu = useUIStore((s) => s.openContextMenu)
  const wallToolPartition = useUIStore((s) => s.wallToolPartition)
  const toast = useUIStore((s) => s.toast)
  const dark = usePrefsStore((s) => s.theme) === 'escuro'

  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [view, setView] = useState<View>({ x: 80, y: 60, zoom: 1 })
  const [spaceDown, setSpaceDown] = useState(false)
  const [guides, setGuides] = useState<Guide[]>([])
  const [marquee, setMarquee] = useState<{ a: Point; b: Point } | null>(null)
  const [draft, setDraft] = useState<Point[]>([])
  const [hoverPt, setHoverPt] = useState<Point | null>(null)
  const panRef = useRef<{ sx: number; sy: number; vx: number; vy: number } | null>(null)
  // Toque (celular/tablet): um dedo arrasta a planta, dois dedos aproximam; toque curto seleciona/desenha.
  const touchRef = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null)
  const pinchRef = useRef<{ d0: number; zoom0: number; wx: number; wy: number } | null>(null)
  const tapTarget = useRef<EntityRef | null>(null)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  const [touchMode, setTouchMode] = useState(false)
  const dragRef = useRef<{ id: string; starts: Map<string, Point>; origin: Point } | null>(null)
  const endpointDrag = useRef<{ wallId: string; end: 'start' | 'end'; linked: { wallId: string; end: 'start' | 'end' }[] } | null>(null)

  const scale = PIXELS_PER_METER * view.zoom
  const px = 1 / scale
  const s = project.settings
  const unit = s.unit
  const selIds = useMemo(() => new Set(selection.map((r) => r.id)), [selection])
  const structureEditable = !s.structureLocked

  // ---------- Tamanho do container ----------
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const fit = useCallback(() => {
    const pts: Point[] = [...project.walls.flatMap((w) => wallPolygon(w)), ...project.rooms.flatMap((r) => r.polygon), ...project.items.flatMap(itemWorldFootprint)]
    const el = containerRef.current
    if (!pts.length || !el) return
    const b = polygonBounds(pts)
    const w = el.clientWidth
    const h = el.clientHeight
    // Telas estreitas: margens menores e espaço reservado embaixo para a paleta de ferramentas.
    const narrow = w < 768
    const mx = narrow ? 32 : 120
    const top = narrow ? 24 : 50
    const bottom = narrow ? 88 : 50
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((w - mx) / ((b.maxX - b.minX) * PIXELS_PER_METER), (h - top - bottom) / ((b.maxY - b.minY) * PIXELS_PER_METER))))
    const sc = PIXELS_PER_METER * z
    setView({ zoom: z, x: w / 2 - ((b.minX + b.maxX) / 2) * sc, y: top + (h - top - bottom) / 2 - ((b.minY + b.maxY) / 2) * sc })
  }, [project])

  // Enquadra ao abrir um projeto
  const fittedFor = useRef<string | null>(null)
  useEffect(() => {
    if (fittedFor.current !== project.id && size.w > 50) {
      fittedFor.current = project.id
      fit()
    }
  }, [project.id, size.w, fit])

  useEffect(() => setZoom(view.zoom), [view.zoom, setZoom])

  // Ponte de testes/automação: conversão de coordenadas
  useEffect(() => {
    window.__CASA_2D__ = {
      worldToClient: (x, y) => {
        const r = containerRef.current!.getBoundingClientRect()
        return { x: r.left + view.x + x * scale, y: r.top + view.y + y * scale }
      },
      fit,
      getView: () => view,
    }
  }, [view, scale, fit])

  // Escuta "enquadrar" disparado por atalhos
  useEffect(() => {
    const h = () => fit()
    window.addEventListener('casa:fit', h)
    return () => window.removeEventListener('casa:fit', h)
  }, [fit])

  // ---------- Teclas locais (espaço = panorâmica, Enter/Esc finalizam ferramentas) ----------
  const finishDraft = useCallback(() => {
    if (tool === 'room' && draft.length >= 3) {
      const room = makeRoom({ floorId: project.floors[0].id, name: `Ambiente ${project.rooms.length + 1}`, polygon: draft, status: 'planejado' })
      apply((p) => addRoom(p, room))
      select([{ type: 'room', id: room.id }])
      toast('Ambiente criado.', 'sucesso')
    }
    setDraft([])
  }, [tool, draft, project, apply, select, toast])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.code === 'Space') {
        setSpaceDown(true)
        e.preventDefault()
      }
      if (e.key === 'Escape') {
        if (draft.length) {
          if (tool === 'room') finishDraft()
          else setDraft([])
        } else if (tool !== 'select') setTool('select')
      }
      if (e.key === 'Enter' && draft.length) finishDraft()
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [draft, tool, finishDraft, setTool])

  useEffect(() => setDraft([]), [tool])

  // ---------- Conversões ----------
  const pointerWorld = (): Point | null => {
    const st = stageRef.current
    const p = st?.getPointerPosition()
    if (!p) return null
    return { x: (p.x - view.x) / scale, y: (p.y - view.y) / scale }
  }

  const anchors = useMemo(() => [...project.walls.flatMap((w) => [w.start, w.end]), ...project.rooms.flatMap((r) => r.polygon)], [project.walls, project.rooms])
  const snapPt = (p: Point, from?: Point | null) => snapPoint(p, { anchors, from, grid: s.gridSize, enabled: s.snap, tolerance: 8 * px + 0.02 })

  // ---------- Transformer ----------
  const singleItem = selection.length === 1 && selection[0].type === 'item' ? project.items.find((i) => i.id === selection[0].id) : undefined
  const transformable = !!singleItem && !singleItem.locked && tool === 'select' && singleItem.visible
  useEffect(() => {
    const tr = trRef.current
    if (!tr) return
    if (transformable && singleItem) {
      const node = stageRef.current?.findOne(`#item-${singleItem.id}`)
      tr.nodes(node ? [node] : [])
    } else tr.nodes([])
    tr.getLayer()?.batchDraw()
  }, [transformable, singleItem, project])

  // ---------- Zoom e panorâmica ----------
  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const st = stageRef.current!
    const pointer = st.getPointerPosition()!
    const factor = e.evt.deltaY > 0 ? 1 / 1.12 : 1.12
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * factor))
    const wx = (pointer.x - view.x) / scale
    const wy = (pointer.y - view.y) / scale
    const ns = PIXELS_PER_METER * z
    setView({ zoom: z, x: pointer.x - wx * ns, y: pointer.y - wy * ns })
  }

  const panning = tool === 'pan' || spaceDown

  const onStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    openContextMenu(null)
    const btn = e.evt.button
    if (btn === 1 || (btn === 0 && panning)) {
      panRef.current = { sx: e.evt.clientX, sy: e.evt.clientY, vx: view.x, vy: view.y }
      return
    }
    if (btn !== 0) return
    const wp = pointerWorld()
    if (!wp) return
    const onEmpty = e.target === e.target.getStage() || e.target.name() === 'bg'
    if (tool === 'select' && onEmpty) {
      if (!e.evt.shiftKey) select([])
      setMarquee({ a: wp, b: wp })
    }
  }

  const onStageMouseMove = () => {
    const wp = pointerWorld()
    if (!wp) return
    setCursor(wp)
    if (panRef.current) {
      const st = stageRef.current!
      const p = st.getPointerPosition()!
      const r = st.container().getBoundingClientRect()
      setView((v) => ({ ...v, x: panRef.current!.vx + (p.x + r.left - panRef.current!.sx), y: panRef.current!.vy + (p.y + r.top - panRef.current!.sy) }))
      return
    }
    if (marquee) setMarquee({ ...marquee, b: wp })
    if (tool === 'wall' || tool === 'room' || tool === 'measure') setHoverPt(snapPt(wp, draft[draft.length - 1]))
    else if (tool === 'opening') setHoverPt(wp)
    else if (hoverPt) setHoverPt(null)
  }

  const onStageMouseUp = () => {
    panRef.current = null
    if (marquee) {
      const minX = Math.min(marquee.a.x, marquee.b.x)
      const maxX = Math.max(marquee.a.x, marquee.b.x)
      const minY = Math.min(marquee.a.y, marquee.b.y)
      const maxY = Math.max(marquee.a.y, marquee.b.y)
      if (maxX - minX > 4 * px || maxY - minY > 4 * px) {
        const refs: EntityRef[] = []
        for (const it of project.items) {
          if (!it.visible) continue
          const b = itemWorldBounds(it)
          if (b.minX >= minX && b.maxX <= maxX && b.minY >= minY && b.maxY <= maxY) refs.push({ type: 'item', id: it.id })
        }
        for (const w of project.walls) {
          const b = polygonBounds(wallPolygon(w))
          if (b.minX >= minX && b.maxX <= maxX && b.minY >= minY && b.maxY <= maxY) refs.push({ type: 'wall', id: w.id })
        }
        const cur = useUIStore.getState().selection
        const merged = [...cur, ...refs.filter((r) => !cur.some((c) => c.id === r.id))]
        select(merged)
      }
      setMarquee(null)
    }
  }

  // ---------- Cliques das ferramentas ----------
  const onStageClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.evt.button !== 0 || panning) return
    const raw = pointerWorld()
    if (!raw) return
    handleToolAt(raw)
  }

  const handleToolAt = (raw: Point) => {
    const tool = useUIStore.getState().tool
    if (tool === 'wall' || tool === 'room' || tool === 'measure') {
      const p = snapPt(raw, draft[draft.length - 1])
      if (tool === 'measure') {
        if (draft.length === 0) setDraft([p])
        else {
          const m = { id: uid('meas'), type: 'measurement' as const, name: `Medição ${project.measurements.length + 1}`, a: draft[0], b: p, createdAt: nowIso() }
          if (distance(m.a, m.b) > 0.005) {
            apply((pr) => addMeasurement(pr, m))
            toast(`Distância medida: ${formatLength(distance(m.a, m.b), unit)}`, 'sucesso')
          }
          setDraft([])
        }
        return
      }
      if (tool === 'wall') {
        if (s.structureLocked) return toast('A estrutura está bloqueada.', 'info')
        if (draft.length > 0) {
          const a = draft[draft.length - 1]
          if (distance(a, p) < 0.01) return finishDraft()
          const wall = makeWall({
            floorId: project.floors[0].id,
            start: a,
            end: p,
            thickness: wallToolPartition ? 0.08 : s.defaultWallThickness,
            height: project.floors[0].ceilingHeight,
            name: wallToolPartition ? 'Divisória' : `Parede ${project.walls.length + 1}`,
            status: 'planejado',
            partition: wallToolPartition,
          })
          apply((pr) => addWall(pr, wall))
        }
        setDraft([...draft, p])
        return
      }
      if (tool === 'room') {
        if (draft.length >= 3 && distance(p, draft[0]) < 10 * px + 0.02) return finishDraft()
        setDraft([...draft, p])
        return
      }
    }
    if (tool === 'opening') {
      if (s.structureLocked) return toast('A estrutura está bloqueada.', 'info')
      const hit = nearestWall(project, raw, 0.6)
      if (!hit) return toast('Clique sobre uma parede para inserir a abertura.', 'info')
      const o = makeOpening({ kind: openingKind, wallId: hit.wall.id, offset: hit.t, status: 'planejado', blindex: useUIStore.getState().openingBlindex ?? undefined })
      apply((pr) => addOpening(pr, o))
      select([{ type: 'opening', id: o.id }])
      setTool('select')
    }
  }

  const onDblClick = () => {
    if (draft.length && (tool === 'wall' || tool === 'room')) finishDraft()
  }

  // ---------- Toque ----------
  const touchTarget = (ref: EntityRef) => () => {
    if (!tapTarget.current) tapTarget.current = ref
  }

  const touchCenter = (t: TouchList) => {
    const r = containerRef.current!.getBoundingClientRect()
    return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) }
  }

  const onStageTouchStart = (e: Konva.KonvaEventObject<TouchEvent>) => {
    if (!touchMode) setTouchMode(true)
    openContextMenu(null)
    const t = e.evt.touches
    if (t.length >= 2) {
      // Segundo dedo: cancela arrastes e inicia a pinça.
      stageRef.current?.find('Group').forEach((n) => n.isDragging() && n.stopDrag())
      const c = touchCenter(t)
      pinchRef.current = { d0: Math.max(c.d, 1), zoom0: view.zoom, wx: (c.x - view.x) / scale, wy: (c.y - view.y) / scale }
      touchRef.current = null
      tapTarget.current = null
      return
    }
    touchRef.current = { sx: t[0].clientX, sy: t[0].clientY, vx: view.x, vy: view.y, moved: false }
  }

  const onStageTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    e.evt.preventDefault()
    const t = e.evt.touches
    const pin = pinchRef.current
    if (pin && t.length >= 2) {
      const c = touchCenter(t)
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (pin.zoom0 * c.d) / pin.d0))
      const ns = PIXELS_PER_METER * z
      setView({ zoom: z, x: c.x - pin.wx * ns, y: c.y - pin.wy * ns })
      return
    }
    const tr = touchRef.current
    if (!tr || t.length !== 1) return
    const dx = t[0].clientX - tr.sx
    const dy = t[0].clientY - tr.sy
    if (!tr.moved && Math.hypot(dx, dy) < 8) return
    tr.moved = true
    if (Konva.isDragging()) return
    setView((v) => ({ ...v, x: tr.vx + dx, y: tr.vy + dy }))
  }

  const onStageTouchEnd = (e: Konva.KonvaEventObject<TouchEvent>) => {
    if (pinchRef.current) {
      if (e.evt.touches.length < 2) pinchRef.current = null
      touchRef.current = null
      tapTarget.current = null
      return
    }
    const tr = touchRef.current
    const target = tapTarget.current
    touchRef.current = null
    tapTarget.current = null
    if (!tr || tr.moved || Konva.isDragging()) return
    // Toque curto
    const r = containerRef.current!.getBoundingClientRect()
    const raw = { x: (tr.sx - r.left - view.x) / scale, y: (tr.sy - r.top - view.y) / scale }
    const now = Date.now()
    const dbl = lastTap.current && now - lastTap.current.t < 350 && Math.hypot(tr.sx - lastTap.current.x, tr.sy - lastTap.current.y) < 24
    lastTap.current = { t: now, x: tr.sx, y: tr.sy }
    if (tool === 'select') return select(target ? [target] : [])
    if (tool === 'pan') return
    if (dbl && draft.length && (tool === 'wall' || tool === 'room')) return finishDraft()
    handleToolAt(raw)
  }

  // ---------- Seleção de entidades ----------
  const selectRef = (ref: EntityRef, e: Konva.KonvaEventObject<MouseEvent>) => {
    // Ferramenta lida no momento do evento: trocar de ferramenta (ex.: tecla V) e clicar logo em seguida
    // não pode usar a ferramenta anterior, ainda presa na última renderização.
    if (useUIStore.getState().tool !== 'select' || e.evt.button !== 0 || panning) return
    e.cancelBubble = true
    if (e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey) toggleSelect(ref)
    else if (!selIds.has(ref.id)) select([ref])
  }

  const contextFor = (ref: EntityRef) => (e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault()
    e.cancelBubble = true
    if (!selIds.has(ref.id)) select([ref])
    openContextMenu({ x: e.evt.clientX, y: e.evt.clientY, target: ref })
  }

  // ---------- Arraste de itens (com encaixe e linhas auxiliares) ----------
  const onItemDragStart = (item: Item) => {
    checkpoint()
    let sel = useUIStore.getState().selection
    if (!sel.some((r) => r.id === item.id)) {
      sel = [{ type: 'item', id: item.id }]
      select(sel)
    }
    const starts = new Map<string, Point>()
    for (const r of sel) {
      if (r.type !== 'item') continue
      const it = project.items.find((i) => i.id === r.id)
      if (it && !it.locked) starts.set(it.id, it.position)
    }
    dragRef.current = { id: item.id, starts, origin: item.position }
  }

  const onItemDragMove = (item: Item, node: Konva.Node) => {
    const d = dragRef.current
    if (!d) return
    const proposed = { x: node.x(), y: node.y() }
    const others = project.items.filter((i) => !d.starts.has(i.id) && i.visible)
    const { position, guides: g } = snapItemPosition(item, proposed, { walls: project.walls, others, grid: s.gridSize, enabled: s.snap, tolerance: Math.max(0.05, 10 * px) })
    node.position(position)
    setGuides(g)
    const dx = position.x - d.origin.x
    const dy = position.y - d.origin.y
    apply(
      (p) => {
        let n = p
        for (const [id, st] of d.starts) {
          n = updateItem(n, id, { position: { x: Math.round((st.x + dx) * 10000) / 10000, y: Math.round((st.y + dy) * 10000) / 10000 } })
          // Cuba arrastada para cima de uma bancada assenta no tampo.
          const moved = n.items.find((i) => i.id === id)
          const seat = moved && seatBasinPatch(n.items, moved)
          if (seat) n = updateItem(n, id, seat)
        }
        return n
      },
      { record: false },
    )
  }

  const onItemDragEnd = () => {
    dragRef.current = null
    setGuides([])
  }

  const onTransformEnd = (item: Item, node: Konva.Node) => {
    const sx = Math.abs(node.scaleX())
    const sy = Math.abs(node.scaleY())
    node.scaleX(1)
    node.scaleY(1)
    const width = Math.max(0.02, Math.round(item.width * sx * 1000) / 1000)
    const depth = Math.max(0.02, Math.round(item.depth * sy * 1000) / 1000)
    const patch: Partial<Item> = {
      width,
      depth,
      rotation: Math.round(((node.rotation() % 360) + 360) % 360 * 10) / 10,
      position: { x: Math.round(node.x() * 10000) / 10000, y: Math.round(node.y() * 10000) / 10000 },
    }
    if (item.sofa) {
      patch.sofa = {
        ...item.sofa,
        chaiseLength: Math.round(item.sofa.chaiseLength * sy * 1000) / 1000,
        closedDepth: Math.round(item.sofa.closedDepth * sy * 1000) / 1000,
        openDepth: Math.round(item.sofa.openDepth * sy * 1000) / 1000,
      }
    }
    apply((p) => updateItem(p, item.id, patch), { record: false })
  }

  // ---------- Paredes: arraste das extremidades ----------
  const onEndpointStart = (wallId: string, end: 'start' | 'end') => {
    checkpoint()
    const w = project.walls.find((x) => x.id === wallId)!
    const pt = w[end]
    const linked: { wallId: string; end: 'start' | 'end' }[] = []
    for (const o of project.walls) {
      if (o.id === wallId) continue
      if (distance(o.start, pt) < 0.002) linked.push({ wallId: o.id, end: 'start' })
      if (distance(o.end, pt) < 0.002) linked.push({ wallId: o.id, end: 'end' })
    }
    endpointDrag.current = { wallId, end, linked }
  }
  const onEndpointMove = (node: Konva.Circle) => {
    const d = endpointDrag.current
    if (!d) return
    const w = project.walls.find((x) => x.id === d.wallId)!
    const other = d.end === 'start' ? w.end : w.start
    const p = snapPoint({ x: node.x(), y: node.y() }, { anchors: anchors.filter((a) => distance(a, w[d.end]) > 0.002), from: other, grid: s.gridSize, enabled: s.snap, tolerance: 8 * px + 0.02 })
    node.position(p)
    apply(
      (pr) => {
        let n = updateWall(pr, d.wallId, { [d.end]: p })
        for (const l of d.linked) n = updateWall(n, l.wallId, { [l.end]: p })
        return n
      },
      { record: false },
    )
  }

  // ---------- Desenho ----------
  const gridShape = (
    <Shape
      listening={false}
      sceneFunc={(ctx) => {
        if (!s.showGrid) return
        const x0 = -view.x / scale
        const y0 = -view.y / scale
        const x1 = x0 + size.w / scale
        const y1 = y0 + size.h / scale
        let step = s.gridSize
        while (step * scale < 8) step *= 2
        const c = ctx._context
        c.save()
        c.lineWidth = px
        c.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'
        c.beginPath()
        for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
          c.moveTo(x, y0)
          c.lineTo(x, y1)
        }
        for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
          c.moveTo(x0, y)
          c.lineTo(x1, y)
        }
        c.stroke()
        c.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.13)'
        c.beginPath()
        for (let x = Math.floor(x0); x <= x1; x += 1) {
          c.moveTo(x, y0)
          c.lineTo(x, y1)
        }
        for (let y = Math.floor(y0); y <= y1; y += 1) {
          c.moveTo(x0, y)
          c.lineTo(x1, y)
        }
        c.stroke()
        c.restore()
      }}
    />
  )

  const selectedItems = selection.filter((r) => r.type === 'item').map((r) => project.items.find((i) => i.id === r.id)).filter((i): i is Item => !!i)
  const fs = 11 * px
  const dimColor = dark ? COLORS.dimensionDark : COLORS.dimension

  const dimLabel = (a: Point, b: Point, text: string, key: string, color = dimColor) => {
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    return (
      <Group key={key} listening={false}>
        <Line points={[a.x, a.y, b.x, b.y]} stroke={color} strokeWidth={1} dash={[4, 3]} strokeScaleEnabled={false} />
        <Circle x={a.x} y={a.y} radius={2 * px} fill={color} />
        <Circle x={b.x} y={b.y} radius={2 * px} fill={color} />
        <Rect x={mx - 30 * px} y={my - fs * 0.75} width={60 * px} height={fs * 1.5} fill={dark ? '#12161a' : '#ffffff'} opacity={0.9} cornerRadius={3 * px} />
        <Text text={text} x={mx - 30 * px} y={my - fs / 2} width={60 * px} align="center" fontSize={fs} fill={color} />
      </Group>
    )
  }

  const openingHover = tool === 'opening' && hoverPt ? nearestWall(project, hoverPt, 0.6) : null
  const cursorStyle = panning ? (panRef.current ? 'grabbing' : 'grab') : tool === 'select' ? 'default' : 'crosshair'

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-canvas" style={{ cursor: cursorStyle, touchAction: 'none' }} data-testid="editor-2d" onContextMenu={(e) => e.preventDefault()}>
      <Stage
        ref={stageRef}
        width={size.w}
        height={size.h}
        x={view.x}
        y={view.y}
        scaleX={scale}
        scaleY={scale}
        onWheel={onWheel}
        onMouseDown={onStageMouseDown}
        onMouseMove={onStageMouseMove}
        onMouseUp={onStageMouseUp}
        onMouseLeave={() => {
          setCursor(null)
          panRef.current = null
        }}
        onClick={onStageClick}
        onDblClick={onDblClick}
        onTouchStart={onStageTouchStart}
        onTouchMove={onStageTouchMove}
        onTouchEnd={onStageTouchEnd}
      >
        <Layer listening={false}>{gridShape}</Layer>
        <Layer>
          {project.rooms.map((r) => (
            <RoomShape
              key={r.id}
              room={r}
              px={px}
              dark={dark}
              unit={unit}
              selected={selIds.has(r.id)}
              showDims={s.showDimensions}
              listening={tool === 'select'}
              onSelect={(e) => selectRef({ type: 'room', id: r.id }, e)}
              onTouchSelect={touchTarget({ type: 'room', id: r.id })}
              onContext={contextFor({ type: 'room', id: r.id })}
            />
          ))}
          {project.walls.map((w) => (
            <WallShape
              key={w.id}
              wall={w}
              openings={project.openings.filter((o) => o.wallId === w.id && o.visible)}
              px={px}
              dark={dark}
              unit={unit}
              selected={selIds.has(w.id)}
              selectedOpeningIds={selIds}
              listening={tool === 'select'}
              draggable={tool === 'select' && !panning && structureEditable && !w.locked && selIds.has(w.id)}
              openingDraggable={(o) => tool === 'select' && !panning && isEditable(project, { type: 'opening', id: o.id }) && (!touchMode || selIds.has(o.id))}
              onSelect={(e) => selectRef({ type: 'wall', id: w.id }, e)}
              onSelectOpening={(o, e) => selectRef({ type: 'opening', id: o.id }, e)}
              onTouchSelect={touchTarget({ type: 'wall', id: w.id })}
              onTouchSelectOpening={(o) => touchTarget({ type: 'opening', id: o.id })()}
              onContext={(e, t) => contextFor(t)(e)}
              onDragStart={() => checkpoint()}
              onDragEnd={(dx, dy) =>
                apply((p) => updateWall(p, w.id, { start: { x: w.start.x + dx, y: w.start.y + dy }, end: { x: w.end.x + dx, y: w.end.y + dy } }), { record: false })
              }
              onOpeningDragStart={(o) => {
                checkpoint()
                select([{ type: 'opening', id: o.id }])
              }}
              onOpeningDragMove={(o, node) => {
                const wp = pointerWorld()
                if (!wp) return
                const L = wallLength(w)
                const pr = projectOnWall(w, wp)
                let off = Math.min(L - o.width / 2, Math.max(o.width / 2, pr.t))
                if (s.snap) off = Math.round(off / s.gridSize) * s.gridSize
                off = Math.min(L - o.width / 2, Math.max(o.width / 2, off))
                node.position({ x: off, y: 0 })
                apply((p) => updateOpening(p, o.id, { offset: Math.round(off * 10000) / 10000 }), { record: false })
              }}
              onOpeningDragEnd={() => undefined}
            />
          ))}
        </Layer>
        <Layer>
          {[...project.items]
            .sort((a, b) => a.elevation - b.elevation)
            .map((it) => {
              const editable = isEditable(project, { type: 'item', id: it.id })
              return (
                <Group
                  key={it.id}
                  id={`item-${it.id}`}
                  x={it.position.x}
                  y={it.position.y}
                  rotation={it.rotation}
                  visible={it.visible}
                  draggable={tool === 'select' && !panning && editable && (!touchMode || selIds.has(it.id))}
                  listening={tool === 'select'}
                  onMouseDown={(e) => selectRef({ type: 'item', id: it.id }, e)}
                  onTouchStart={touchTarget({ type: 'item', id: it.id })}
                  onContextMenu={contextFor({ type: 'item', id: it.id })}
                  onDragStart={() => onItemDragStart(it)}
                  onDragMove={(e) => onItemDragMove(it, e.target)}
                  onDragEnd={onItemDragEnd}
                  onTransformStart={() => checkpoint()}
                  onTransformEnd={(e) => onTransformEnd(it, e.target)}
                >
                  <ItemSymbol item={it} px={px} dark={dark} selected={selIds.has(it.id)} />
                </Group>
              )
            })}
          <Transformer
            ref={trRef}
            rotateEnabled
            keepRatio={false}
            rotationSnaps={s.snap ? [0, 45, 90, 135, 180, 225, 270, 315] : []}
            rotationSnapTolerance={6}
            anchorSize={8}
            borderStroke={COLORS.selected}
            anchorStroke={COLORS.selected}
            ignoreStroke
            flipEnabled={false}
            rotateAnchorOffset={24}
            boundBoxFunc={(oldB, newB) => (newB.width < 5 || newB.height < 5 ? oldB : newB)}
          />
        </Layer>
        <Layer listening={tool === 'select'}>
          {/* Alças das paredes / ambientes selecionados */}
          {tool === 'select' &&
            structureEditable &&
            selection.length === 1 &&
            selection[0].type === 'wall' &&
            (() => {
              const w = project.walls.find((x) => x.id === selection[0].id)
              if (!w || w.locked) return null
              return (['start', 'end'] as const).map((end) => (
                <Handle
                  key={end}
                  testId={`handle-${end}`}
                  x={w[end].x}
                  y={w[end].y}
                  px={px}
                  onDragStart={() => onEndpointStart(w.id, end)}
                  onDragMove={onEndpointMove}
                  onDragEnd={() => (endpointDrag.current = null)}
                />
              ))
            })()}
          {tool === 'select' &&
            structureEditable &&
            selection.length === 1 &&
            selection[0].type === 'room' &&
            (() => {
              const r = project.rooms.find((x) => x.id === selection[0].id)
              if (!r || r.locked) return null
              return r.polygon.map((p, i) => (
                <Handle
                  key={i}
                  x={p.x}
                  y={p.y}
                  px={px}
                  onDragStart={() => checkpoint()}
                  onDragMove={(node) => {
                    const q = snapPt({ x: node.x(), y: node.y() })
                    node.position(q)
                    apply((pr) => updateRoom(pr, r.id, { polygon: r.polygon.map((pp, j) => (j === i ? q : pp)) }), { record: false })
                  }}
                  onDragEnd={() => undefined}
                />
              ))
            })()}
          {/* Medições salvas */}
          {project.measurements.map((m) => {
            const sel = selIds.has(m.id)
            const col = sel ? COLORS.selected : COLORS.measure
            const mx = (m.a.x + m.b.x) / 2
            const my = (m.a.y + m.b.y) / 2
            return (
              <Group
                key={m.id}
                id={`meas-${m.id}`}
                onMouseDown={(e) => selectRef({ type: 'measurement', id: m.id }, e)}
                onTouchStart={touchTarget({ type: 'measurement', id: m.id })}
                onContextMenu={contextFor({ type: 'measurement', id: m.id })}
              >
                <Line points={[m.a.x, m.a.y, m.b.x, m.b.y]} stroke={col} strokeWidth={sel ? 2.5 : 1.5} strokeScaleEnabled={false} hitStrokeWidth={10} />
                <Circle x={m.a.x} y={m.a.y} radius={3 * px} fill={col} />
                <Circle x={m.b.x} y={m.b.y} radius={3 * px} fill={col} />
                <Rect x={mx - 34 * px} y={my - fs} width={68 * px} height={fs * 2} fill={col} cornerRadius={4 * px} />
                <Text text={formatLength(distance(m.a, m.b), unit)} x={mx - 34 * px} y={my - fs / 2} width={68 * px} align="center" fontSize={fs} fill="#fff" />
              </Group>
            )
          })}
        </Layer>
        <Layer listening={false}>
          {/* Cotas dinâmicas do item selecionado */}
          {s.showDimensions &&
            selectedItems.length === 1 &&
            (() => {
              const it = selectedItems[0]
              const cl = itemWallClearances(it, project.walls)
              const b = itemWorldBounds(it)
              return (
                <Group>
                  {cl.filter((c) => c.distance > 0.005 && c.distance < 6).map((c) => dimLabel(c.from, c.to, formatLength(c.distance, unit), c.dir))}
                  <Text
                    text={`${formatLength(it.width, unit)} × ${formatLength(itemFootprintDepth(it), unit)} · h ${formatLength(it.height, unit)}`}
                    x={(b.minX + b.maxX) / 2 - 100 * px}
                    y={b.maxY + 6 * px}
                    width={200 * px}
                    align="center"
                    fontSize={fs}
                    fill={COLORS.selected}
                    fontStyle="bold"
                  />
                </Group>
              )
            })()}
          {/* Distância entre dois objetos selecionados */}
          {selectedItems.length === 2 &&
            (() => {
              const [a, b] = selectedItems
              const d = itemDistance(a, b)
              const pa = closestPoints(itemWorldFootprint(a), itemWorldFootprint(b))
              return dimLabel(pa[0], pa[1], d === 0 ? 'sobrepostos' : formatLength(d, unit), 'pair', COLORS.measure)
            })()}
          {guides.map((g, i) =>
            g.orientation === 'v' ? (
              <Line key={i} points={[g.at, g.from - 0.3, g.at, g.to + 0.3]} stroke={COLORS.guide} strokeWidth={1} dash={[6, 4]} strokeScaleEnabled={false} />
            ) : (
              <Line key={i} points={[g.from - 0.3, g.at, g.to + 0.3, g.at]} stroke={COLORS.guide} strokeWidth={1} dash={[6, 4]} strokeScaleEnabled={false} />
            ),
          )}
          {marquee && (
            <Rect
              x={Math.min(marquee.a.x, marquee.b.x)}
              y={Math.min(marquee.a.y, marquee.b.y)}
              width={Math.abs(marquee.b.x - marquee.a.x)}
              height={Math.abs(marquee.b.y - marquee.a.y)}
              fill="rgba(13,148,136,0.08)"
              stroke={COLORS.selected}
              strokeWidth={1}
              dash={[4, 3]}
              strokeScaleEnabled={false}
            />
          )}
          {/* Pré-visualização das ferramentas */}
          {(tool === 'wall' || tool === 'room' || tool === 'measure') && hoverPt && (
            <Group>
              <Circle x={hoverPt.x} y={hoverPt.y} radius={4 * px} fill={COLORS.selected} />
              {draft.length > 0 &&
                (() => {
                  const a = draft[draft.length - 1]
                  const col = tool === 'measure' ? COLORS.measure : COLORS.selected
                  return (
                    <>
                      {tool === 'room' && <Line points={[...draft.flatMap((p) => [p.x, p.y]), hoverPt.x, hoverPt.y]} closed fill="rgba(13,148,136,0.12)" stroke={col} strokeWidth={1.5} strokeScaleEnabled={false} />}
                      {tool === 'wall' && (
                        <Line
                          points={[a.x, a.y, hoverPt.x, hoverPt.y]}
                          stroke={col}
                          opacity={0.45}
                          strokeWidth={(wallToolPartition ? 0.08 : s.defaultWallThickness) * scale}
                          strokeScaleEnabled={false}
                        />
                      )}
                      {dimLabel(a, hoverPt, formatLength(distance(a, hoverPt), unit), 'draft', col)}
                    </>
                  )
                })()}
            </Group>
          )}
          {openingHover && (
            <Circle x={openingHover.point.x} y={openingHover.point.y} radius={6 * px} stroke={COLORS.selected} strokeWidth={2} strokeScaleEnabled={false} />
          )}
        </Layer>
      </Stage>
      <ToolHint tool={tool} draftLen={draft.length} />
    </div>
  )
}

function ToolHint({ tool, draftLen }: { tool: string; draftLen: number }) {
  const hints: Record<string, string> = {
    wall: draftLen ? 'Clique para continuar a parede · Duplo clique, Enter ou Esc para terminar' : 'Clique para iniciar a parede (encaixe na grade e nas extremidades)',
    room: draftLen ? 'Clique nos vértices · clique no primeiro ponto, Enter ou duplo clique para fechar' : 'Clique para iniciar o contorno do ambiente',
    measure: draftLen ? 'Clique no segundo ponto para medir' : 'Clique no primeiro ponto da medição',
    opening: 'Clique sobre uma parede para inserir a abertura · Esc cancela',
    pan: 'Arraste para mover a vista · roda do mouse para zoom',
  }
  if (!hints[tool]) return null
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-fg/85 px-3 py-1 text-[12px] text-bg shadow" data-testid="tool-hint">
      {hints[tool]}
    </div>
  )
}

function nearestWall(p: Project, pt: Point, maxDist: number) {
  let best: { wall: Project['walls'][number]; t: number; point: Point; dist: number } | null = null
  for (const w of p.walls) {
    if (!w.visible) continue
    const pr = projectOnWall(w, pt)
    if (pr.dist < maxDist && (!best || pr.dist < best.dist)) best = { wall: w, t: pr.tClamped, point: pr.closest, dist: pr.dist }
  }
  return best
}

function closestPoints(a: Point[], b: Point[]): [Point, Point] {
  let best: [Point, Point] = [a[0], b[0]]
  let bd = Infinity
  const segClosest = (p: Point, s0: Point, s1: Point) => projectOnWall({ start: s0, end: s1 }, p).closest
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      const q1 = segClosest(a[i], b[j], b[(j + 1) % b.length])
      const d1 = distance(a[i], q1)
      if (d1 < bd) {
        bd = d1
        best = [a[i], q1]
      }
      const q2 = segClosest(b[j], a[i], a[(i + 1) % a.length])
      const d2 = distance(b[j], q2)
      if (d2 < bd) {
        bd = d2
        best = [q2, b[j]]
      }
    }
  }
  if (polygonDistance(a, b) === 0) return [best[0], best[0]]
  return best
}

