import { router } from 'expo-router'
import { View } from 'react-native'
import { DoorOpen, PanelTop, SquareDashed } from 'lucide-react-native'
import { makeOpening, OPENING_DEFAULTS } from '@shared/domain/factory'
import { finishFrom } from '@shared/domain/materials'
import { roomStats, wallLength } from '@shared/domain/geometry'
import { addOpening, setWallLength, updateOpening, updateRoom, updateWall } from '@shared/domain/operations'
import { BLINDEX_MODES, blindexModeLabel, blindexPatch, hasCenterOpening, supportsBlindex } from '@shared/domain/blindex'
import type { BlindexMode, Measurement, Opening, OpeningKind, Project, Room, Wall, WallFace } from '@shared/domain/schema'
import { formatArea, formatLength } from '@shared/domain/units'
import { AppText, Button, CommitTextField, FieldRow, ListRow, NumberField, Section, SelectField, SwitchRow } from '@/components/ui'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { space } from '@/theme'
import { FinishEditor, FlagsRow, InfoRow, StatusSection, useApply, useEditable } from './common'
import { OPENING_KIND_LABEL } from './labels'

export function WallInspector({ wall, project }: { wall: Wall; project: Project }) {
  const ref = { type: 'wall' as const, id: wall.id }
  const run = useApply(ref)
  const editable = useEditable(ref)
  const u = project.settings.unit
  const set = (patch: Partial<Wall>, allowLocked = false) => run((p) => updateWall(p, wall.id, patch), { allowLocked })
  const L = wallLength(wall)
  const openings = project.openings.filter((o) => o.wallId === wall.id)

  const insert = (kind: OpeningKind) => {
    const d = OPENING_DEFAULTS[kind]
    if (d.width > L) {
      useUIStore.getState().toast('A parede é menor que a largura padrão da abertura.', 'info')
      return
    }
    const o = makeOpening({ kind, wallId: wall.id, offset: L / 2, sillHeight: d.sill })
    run((p) => addOpening(p, o))
    useUIStore.getState().select({ type: 'opening', id: o.id })
    useUIStore.getState().toast(`${OPENING_KIND_LABEL[kind]} inserida no centro da parede. Arraste na planta para posicionar.`, 'sucesso')
  }

  const faceEditor = (side: 'left' | 'right', label: string) => {
    const f = wall.faces[side]
    const setFace = (nf: WallFace) => set({ faces: { ...wall.faces, [side]: nf } })
    return (
      <View style={{ gap: space.md }}>
        <FinishEditor
          title={label}
          finish={f.finish}
          categories={['parede']}
          onChange={(fin) => setFace({ ...f, finish: fin })}
          disabled={!editable}
        />
        <Section title={`${label}: barrado`}>
          <View style={{ gap: space.md }}>
            <SwitchRow
              label="Revestimento até meia altura (barrado)"
              value={!!f.wainscot}
              disabled={!editable}
              onChange={(b) =>
                setFace({
                  ...f,
                  wainscot: b ? { height: 1.2, finish: finishFrom('parede_revestimento_ceramico'), heightConfirmation: 'estimado' } : null,
                })
              }
            />
            {f.wainscot && (
              <NumberField
                label={`Altura do barrado${f.wainscot.heightConfirmation !== 'confirmado' ? ' (estimada)' : ''}`}
                value={f.wainscot.height}
                unit={u}
                min={0.05}
                max={wall.height}
                onCommit={(m) => setFace({ ...f, wainscot: { ...f.wainscot!, height: m } })}
                disabled={!editable}
              />
            )}
          </View>
        </Section>
      </View>
    )
  }

  return (
    <View style={{ gap: space.xl }} testID="wall-inspector">
      <Section title="Parede">
        <View style={{ gap: space.md }}>
          <CommitTextField label="Nome" value={wall.name} onCommit={(name) => set({ name })} disabled={!editable} />
          <FieldRow>
            <NumberField
              label="Comprimento"
              value={L}
              unit={u}
              min={0.05}
              max={100}
              onCommit={(m) => run((p) => setWallLength(p, wall.id, m))}
              disabled={!editable}
              testID="wall-length"
            />
            <NumberField
              label="Espessura"
              value={wall.thickness}
              unit={u}
              min={0.02}
              max={1}
              onCommit={(m) => set({ thickness: m })}
              disabled={!editable}
            />
          </FieldRow>
          <NumberField
            label="Altura"
            value={wall.height}
            unit={u}
            min={0.1}
            max={10}
            onCommit={(m) => set({ height: m })}
            disabled={!editable}
          />
          <SwitchRow label="Divisória (parede leve)" value={wall.partition} onChange={(b) => set({ partition: b })} disabled={!editable} />
          <FlagsRow e={wall} onToggle={(k, v) => set({ [k]: v }, true)} />
          <AppText variant="caption" tone="muted">
            Comprimento medido no eixo da parede. Ao alterar a espessura, a parede cresce igualmente para os dois lados do eixo.
          </AppText>
        </View>
      </Section>

      <Section title="Portas, janelas e passagens">
        <View style={{ gap: space.sm }}>
          {openings.map((o) => (
            <ListRow
              key={o.id}
              title={o.name}
              subtitle={`${OPENING_KIND_LABEL[o.kind]} · ${formatLength(o.width, u)} × ${formatLength(o.height, u)}`}
              chevron
              divider
              onPress={() => useUIStore.getState().select({ type: 'opening', id: o.id })}
            />
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button size="sm" variant="secondary" icon={DoorOpen} label="Porta" onPress={() => insert('door')} disabled={!editable} />
            <Button size="sm" variant="secondary" icon={PanelTop} label="Janela" onPress={() => insert('window')} disabled={!editable} />
            <Button
              size="sm"
              variant="secondary"
              icon={SquareDashed}
              label="Passagem"
              onPress={() => insert('opening')}
              disabled={!editable}
            />
          </View>
        </View>
      </Section>

      {faceEditor('left', 'Face esquerda')}
      {faceEditor('right', 'Face direita')}
      <StatusSection e={wall} onChange={(patch) => set(patch, true)} disabled={!editable} />
    </View>
  )
}

export function OpeningInspector({ opening, project }: { opening: Opening; project: Project }) {
  const ref = { type: 'opening' as const, id: opening.id }
  const run = useApply(ref)
  const editable = useEditable(ref)
  const u = project.settings.unit
  const wall = project.walls.find((w) => w.id === opening.wallId)
  const L = wall ? wallLength(wall) : 10
  const set = (patch: Partial<Opening>, allowLocked = false) => run((p) => updateOpening(p, opening.id, patch), { allowLocked })
  return (
    <View style={{ gap: space.xl }} testID="opening-inspector">
      <Section title={OPENING_KIND_LABEL[opening.kind]}>
        <View style={{ gap: space.md }}>
          <CommitTextField label="Nome" value={opening.name} onCommit={(name) => set({ name })} disabled={!editable} />
          <FieldRow>
            <NumberField
              label="Largura"
              value={opening.width}
              unit={u}
              min={0.1}
              max={L}
              onCommit={(m) => set({ width: m, offset: Math.min(Math.max(opening.offset, m / 2), L - m / 2) })}
              disabled={!editable}
            />
            <NumberField
              label="Altura"
              value={opening.height}
              unit={u}
              min={0.1}
              max={wall?.height ?? 5}
              onCommit={(m) => set({ height: m })}
              disabled={!editable}
            />
          </FieldRow>
          <FieldRow>
            <NumberField
              label="Peitoril"
              value={opening.sillHeight}
              unit={u}
              min={0}
              max={wall?.height ?? 5}
              onCommit={(m) => set({ sillHeight: m })}
              disabled={!editable}
            />
            <NumberField
              label="Centro desde o início"
              value={opening.offset}
              unit={u}
              min={opening.width / 2}
              max={L - opening.width / 2}
              onCommit={(m) => set({ offset: m })}
              disabled={!editable}
            />
          </FieldRow>
          {supportsBlindex(opening.kind) && (
            <SelectField
              label="Blindex (vidro temperado)"
              value={opening.blindex ?? 'nao'}
              disabled={!editable}
              options={[
                { value: 'nao', label: 'Não (esquadria comum)' },
                ...BLINDEX_MODES.map((m) => ({ value: m, label: blindexModeLabel(opening.kind, m) })),
              ]}
              onChange={(v) => set(blindexPatch(opening, v === 'nao' ? null : (v as BlindexMode)))}
            />
          )}
          {opening.kind === 'door' && opening.blindex && opening.blindex !== 'fixo' && (
            <SwitchRow
              label="Abertura no meio"
              description={opening.blindex === 'correr' ? 'Folhas centrais correm para os lados' : 'Duas folhas que abrem a partir do centro'}
              value={hasCenterOpening(opening, opening.blindex, opening.width)}
              onChange={(centerOpening) => set({ centerOpening })}
              disabled={!editable}
            />
          )}
          {opening.kind === 'door' && (!opening.blindex || (opening.blindex === 'abrir' && !hasCenterOpening(opening, 'abrir', opening.width))) && (
            <FieldRow>
              <SelectField
                label="Dobradiça"
                value={opening.hinge}
                disabled={!editable}
                options={[
                  { value: 'start', label: 'Lado inicial' },
                  { value: 'end', label: 'Lado final' },
                ]}
                onChange={(hinge) => set({ hinge })}
              />
              <SelectField
                label="Abre para"
                value={opening.swing}
                disabled={!editable}
                options={[
                  { value: 'left', label: 'Lado esquerdo' },
                  { value: 'right', label: 'Lado direito' },
                ]}
                onChange={(swing) => set({ swing })}
              />
            </FieldRow>
          )}
          <FlagsRow e={opening} onToggle={(k, v) => set({ [k]: v }, true)} />
          {wall && (
            <Button
              size="sm"
              variant="ghost"
              label={`Parede: ${wall.name}`}
              onPress={() => useUIStore.getState().select({ type: 'wall', id: wall.id })}
            />
          )}
        </View>
      </Section>
      <FinishEditor
        title="Material"
        finish={opening.finish}
        categories={['esquadria', 'movel']}
        onChange={(f) => set({ finish: f })}
        disabled={!editable}
      />
      <StatusSection e={opening} onChange={(patch) => set(patch, true)} disabled={!editable} />
    </View>
  )
}

export function RoomInspector({ room, project }: { room: Room; project: Project }) {
  const ref = { type: 'room' as const, id: room.id }
  const run = useApply(ref)
  const editable = useEditable(ref)
  const u = project.settings.unit
  const set = (patch: Partial<Room>, allowLocked = false) => run((p) => updateRoom(p, room.id, patch), { allowLocked })
  const st = roomStats(room, project.items)
  const photos = project.referenceImages.filter((i) => i.roomId === room.id)
  return (
    <View style={{ gap: space.xl }} testID="room-inspector">
      <Section title="Ambiente">
        <View style={{ gap: space.md }}>
          <CommitTextField label="Nome" value={room.name} onCommit={(name) => set({ name })} disabled={!editable} />
          <View>
            <InfoRow label="Área" value={formatArea(st.area)} />
            <InfoRow label="Perímetro" value={formatLength(st.perimeter, u)} />
            <InfoRow label="Área ocupada (piso)" value={formatArea(st.occupied)} />
            <InfoRow label="Área livre" value={formatArea(st.free)} />
          </View>
          <CommitTextField
            label="Observações de acabamento"
            value={room.notes}
            onCommit={(notes) => set({ notes })}
            disabled={!editable}
            multiline
          />
          <FlagsRow e={room} onToggle={(k, v) => set({ [k]: v }, true)} />
          <Button
            size="sm"
            variant="secondary"
            label={photos.length ? `Ver ${photos.length} fotografia(s) do ambiente` : 'Adicionar fotografias deste ambiente'}
            onPress={() => router.navigate({ pathname: '/photos', params: { room: room.id } })}
          />
        </View>
      </Section>
      <FinishEditor
        title="Piso"
        finish={room.floorFinish}
        categories={['piso']}
        onChange={(floorFinish) => set({ floorFinish })}
        disabled={!editable}
      />
      <FinishEditor
        title="Teto"
        finish={room.ceilingFinish}
        categories={['teto']}
        onChange={(ceilingFinish) => set({ ceilingFinish })}
        disabled={!editable}
      />
      <StatusSection e={room} onChange={(patch) => set(patch, true)} disabled={!editable} />
    </View>
  )
}

export function MeasurementInspector({ m, project }: { m: Measurement; project: Project }) {
  const u = project.settings.unit
  const apply = useProjectStore((s) => s.apply)
  const L = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y)
  return (
    <View style={{ gap: space.xl }} testID="measurement-inspector">
      <Section title="Medição">
        <View style={{ gap: space.md }}>
          <CommitTextField
            label="Nome"
            value={m.name}
            onCommit={(name) => apply((p) => ({ ...p, measurements: p.measurements.map((x) => (x.id === m.id ? { ...x, name } : x)) }))}
          />
          <InfoRow label="Distância" value={formatLength(L, u)} />
          <InfoRow label="Δ horizontal" value={formatLength(Math.abs(m.b.x - m.a.x), u)} />
          <InfoRow label="Δ vertical" value={formatLength(Math.abs(m.b.y - m.a.y), u)} />
        </View>
      </Section>
    </View>
  )
}
