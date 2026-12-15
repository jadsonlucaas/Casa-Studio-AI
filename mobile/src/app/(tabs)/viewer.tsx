import { Component, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useIsFocused } from 'expo-router'
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler'
import { Box as BoxIcon } from 'lucide-react-native'
import { polygonCentroid } from '@shared/domain/geometry'
import { findEntity } from '@shared/domain/operations'
import { AppText, Badge, EmptyState, ErrorState, Segmented, SwitchRow } from '@/components/ui'
import { Scene3D, type OrbitState, type SceneToggles } from '@/features/viewer3d/Scene3D'
import { sceneExtent } from '@/features/viewer3d/sceneData'
import { useResponsive } from '@/hooks/useResponsive'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { elevation, radius, space, useTheme } from '@/theme'

type ViewPreset = 'perspectiva' | 'superior' | 'isometrica' | 'interna'

const DEG = Math.PI / 180

/** Visualização 3D sincronizada com a planta: girar com um dedo, aproximar e deslocar com dois. */
export default function ViewerScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { isTablet } = useResponsive()
  const focused = useIsFocused()
  const project = useProjectStore((s) => s.project)
  const selection = useUIStore((s) => s.selection)
  const [preset, setPreset] = useState<ViewPreset>('perspectiva')
  const [toggles, setToggles] = useState<SceneToggles>({ walls: true, ceiling: false, furniture: true })
  const extent = useMemo(() => (project ? sceneExtent(project) : { cx: 0, cz: 0, radius: 5 }), [project])
  const [orbit, setOrbit] = useState<OrbitState>(() => presetOrbit('perspectiva', extent, project))
  const orbitRef = useRef(orbit)
  useLayoutEffect(() => {
    orbitRef.current = orbit
  }, [orbit])
  const start = useRef<{ orbit: OrbitState; focal?: { x: number; y: number } } | null>(null)

  // Troca de projeto: reposiciona a câmera na vista atual.
  const [lastProjectId, setLastProjectId] = useState(project?.id)
  if (project?.id !== lastProjectId) {
    setLastProjectId(project?.id)
    setOrbit(presetOrbit(preset, extent, project))
  }
  const choosePreset = (p: ViewPreset) => {
    setPreset(p)
    setOrbit(presetOrbit(p, extent, project))
    if (p === 'interna') setToggles((t) => ({ ...t, ceiling: true, walls: true }))
  }

  const interior = preset === 'interna'
  const h = useRef({
    panBegin: () => {
      start.current = { orbit: orbitRef.current }
    },
    pan: (dx: number, dy: number) => {
      const s = start.current
      if (!s) return
      const o = s.orbit
      const k = interior ? 0.005 : 0.008
      const phiMin = interior ? 20 * DEG : 0.02
      const phiMax = interior ? 160 * DEG : 88 * DEG
      setOrbit({ ...o, theta: o.theta - dx * k, phi: Math.min(phiMax, Math.max(phiMin, o.phi - dy * k)) })
    },
    pinchBegin: (fx: number, fy: number) => {
      start.current = { orbit: orbitRef.current, focal: { x: fx, y: fy } }
    },
    pinch: (scale: number, fx: number, fy: number) => {
      const s = start.current
      if (!s?.focal) return
      const o = s.orbit
      const dx = fx - s.focal.x
      const dy = fy - s.focal.y
      // Desloca o alvo no plano do piso, relativo à direção da câmera.
      const panK = Math.max(0.004, o.radius * 0.0022)
      const right: [number, number] = [Math.cos(o.theta), -Math.sin(o.theta)]
      const fwd: [number, number] = [-Math.sin(o.theta), -Math.cos(o.theta)]
      if (interior) {
        const step = (scale - 1) * 2.5
        setOrbit({
          ...o,
          target: [o.target[0] + fwd[0] * step - right[0] * dx * 0.004, o.target[1], o.target[2] + fwd[1] * step - right[1] * dx * 0.004],
        })
        return
      }
      setOrbit({
        ...o,
        radius: Math.min(60, Math.max(0.6, o.radius / scale)),
        target: [
          o.target[0] - right[0] * dx * panK + fwd[0] * dy * panK,
          o.target[1],
          o.target[2] - right[1] * dx * panK + fwd[1] * dy * panK,
        ],
      })
    },
  })
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    onBegin: () => h.current.panBegin(),
    onUpdate: (e) => h.current.pan(e.translationX, e.translationY),
  })
  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: (e) => h.current.pinchBegin(e.focalX, e.focalY),
    onUpdate: (e) => h.current.pinch(e.scale, e.focalX, e.focalY),
  })
  const gesture = useSimultaneousGestures(pan, pinch)

  const toggle = useCallback((k: keyof SceneToggles) => (v: boolean) => setToggles((t) => ({ ...t, [k]: v })), [])

  if (!project) return null
  if (!project.walls.length && !project.rooms.length) {
    return (
      <EmptyState icon={BoxIcon} title="Nada para mostrar em 3D" message="Desenhe paredes ou ambientes na planta para gerar a cena 3D." />
    )
  }
  const sel = selection && project ? findEntity(project, selection) : undefined

  const controls = (
    <View style={{ gap: space.md }}>
      <Segmented<ViewPreset>
        accessibilityLabel="Vista da câmera"
        value={preset}
        onChange={choosePreset}
        options={[
          { value: 'perspectiva', label: 'Perspectiva' },
          { value: 'superior', label: 'Superior' },
          { value: 'isometrica', label: 'Isométrica' },
          { value: 'interna', label: 'Interna' },
        ]}
      />
      <View style={isTablet ? undefined : styles.toggleRow}>
        <SwitchRow label="Paredes" value={toggles.walls} onChange={toggle('walls')} />
        <SwitchRow label="Teto" value={toggles.ceiling} onChange={toggle('ceiling')} />
        <SwitchRow label="Móveis" value={toggles.furniture} onChange={toggle('furniture')} />
      </View>
    </View>
  )

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={[styles.body, isTablet && { flexDirection: 'row' }]}>
        <GestureDetector gesture={gesture}>
          <View
            style={styles.canvas}
            collapsable={false}
            accessible
            accessibilityLabel={`Vista 3D de ${project.name}. Arraste para girar, use dois dedos para aproximar.`}
          >
            {focused ? (
              <GLBoundary>
                <Scene3D
                  project={project}
                  orbit={orbit}
                  toggles={toggles}
                  selectedId={selection?.type === 'item' ? selection.id : null}
                  background={colors.canvas}
                />
              </GLBoundary>
            ) : null}
            {sel && (
              <View
                style={[styles.chip, elevation.sm, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
                pointerEvents="none"
              >
                <Badge tone="accent" label="Selecionado" />
                <AppText variant="footnote" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {sel.name}
                </AppText>
              </View>
            )}
          </View>
        </GestureDetector>
        {isTablet ? (
          <View style={[styles.side, { backgroundColor: colors.surface, borderLeftColor: colors.border }]}>
            <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
              <AppText variant="title">Visualização 3D</AppText>
              {controls}
              <AppText variant="footnote" tone="muted">
                A cena é gerada da mesma planta: alterações feitas no 2D aparecem aqui imediatamente. Materiais simplificados.
              </AppText>
            </ScrollView>
          </View>
        ) : (
          <View style={[styles.bottom, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>{controls}</View>
        )}
      </View>
    </View>
  )
}

function presetOrbit(
  p: ViewPreset,
  e: { cx: number; cz: number; radius: number },
  project: ReturnType<typeof useProjectStore.getState>['project'],
): OrbitState {
  const target: [number, number, number] = [e.cx, 0.9, e.cz]
  switch (p) {
    case 'superior':
      return { theta: 0, phi: 0.02, radius: e.radius * 2.6, target: [e.cx, 0, e.cz] }
    case 'isometrica':
      return { theta: 45 * DEG, phi: 54.7 * DEG, radius: e.radius * 2.6, target }
    case 'interna': {
      const room = project?.rooms[project.rooms.length > 1 ? 1 : 0]
      const c = room ? polygonCentroid(room.polygon) : { x: e.cx, y: e.cz }
      return { theta: Math.PI, phi: 92 * DEG, radius: 0.05, target: [c.x, 1.6, c.y] }
    }
    default:
      return { theta: -35 * DEG, phi: 52 * DEG, radius: e.radius * 2.4, target }
  }
}

/** Isola falhas do contexto gráfico (GL) para não derrubar o aplicativo. */
class GLBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
  render() {
    if (this.state.error)
      return (
        <ErrorState
          title="Não foi possível iniciar o 3D"
          message={`O aparelho não abriu o contexto gráfico. A planta 2D continua disponível. Detalhe: ${this.state.error}`}
        />
      )
    return this.props.children
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1 },
  canvas: { flex: 1, overflow: 'hidden' },
  chip: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    right: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
  },
  bottom: { padding: space.lg, gap: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg },
  side: { width: 340, borderLeftWidth: StyleSheet.hairlineWidth },
})
