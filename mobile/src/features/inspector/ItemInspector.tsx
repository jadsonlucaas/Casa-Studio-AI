import { useMemo } from 'react'
import { View } from 'react-native'
import { CATALOG, getCatalogEntry, SOFA_TYPE_LABEL } from '@shared/domain/catalog'
import {
  itemDistance,
  itemFootprintDepth,
  itemWallClearances,
  itemWorldFootprint,
  normalizeAngle,
  polygonArea,
} from '@shared/domain/geometry'
import { updateItem } from '@shared/domain/operations'
import type { Item, Project, SofaParams, Unit } from '@shared/domain/schema'
import { formatArea, formatLength } from '@shared/domain/units'
import { AppText, Badge, Button, CommitTextField, FieldRow, NumberField, Section, Segmented, SelectField, SwitchRow } from '@/components/ui'
import { addCatalogItem } from '@/features/library/addItem'
import { space } from '@/theme'
import { FinishEditor, FlagsRow, InfoRow, StatusSection, useApply, useEditable } from './common'

export function ItemInspector({ item, project }: { item: Item; project: Project }) {
  const ref = { type: 'item' as const, id: item.id }
  const run = useApply(ref)
  const editable = useEditable(ref)
  const u = project.settings.unit
  const set = (patch: Partial<Item>, allowLocked = false) => run((p) => updateItem(p, item.id, patch), { allowLocked })
  const entry = getCatalogEntry(item.catalogId)
  const clear = itemWallClearances(item, project.walls)
  const area = polygonArea(itemWorldFootprint(item))
  const nearest = useMemo(() => {
    let best: { name: string; d: number } | null = null
    for (const o of project.items) {
      if (o.id === item.id || !o.visible) continue
      const d = itemDistance(item, o)
      if (!best || d < best.d) best = { name: o.name, d }
    }
    return best
  }, [project.items, item])
  const dirLabel = { left: 'esquerda', right: 'direita', up: 'acima', down: 'abaixo' } as const

  return (
    <View style={{ gap: space.xl }} testID="item-inspector">
      <Section title="Elemento">
        <View style={{ gap: space.md }}>
          <CommitTextField label="Nome" value={item.name} onCommit={(name) => set({ name })} disabled={!editable} testID="prop-name" />
          <FieldRow>
            <InfoBlock label="Categoria" value={item.category} />
            <InfoBlock label="Tipo (biblioteca)" value={entry?.name ?? item.catalogId} />
          </FieldRow>
          <FlagsRow e={item} onToggle={(k, v) => set({ [k]: v }, true)} />
        </View>
      </Section>

      <Section title="Dimensões">
        <View style={{ gap: space.md }}>
          <FieldRow>
            <NumberField
              label="Largura"
              value={item.width}
              unit={u}
              min={0.01}
              max={20}
              onCommit={(m) => set({ width: m })}
              disabled={!editable}
              testID="prop-width"
            />
            <NumberField
              label="Profundidade"
              value={item.depth}
              unit={u}
              min={0.01}
              max={20}
              onCommit={(m) =>
                set(item.sofa?.sofaType === 'retratil' ? { depth: m, sofa: { ...item.sofa, closedDepth: m } } : { depth: m })
              }
              disabled={!editable}
              testID="prop-depth"
            />
          </FieldRow>
          <NumberField
            label="Altura"
            value={item.height}
            unit={u}
            min={0.01}
            max={10}
            onCommit={(m) => set({ height: m })}
            disabled={!editable}
            testID="prop-height"
          />
          {itemFootprintDepth(item) !== item.depth && (
            <AppText variant="footnote" tone="muted">
              Profundidade total ocupada: {formatLength(itemFootprintDepth(item), u)}
            </AppText>
          )}
        </View>
      </Section>

      <Section title="Posição e rotação">
        <View style={{ gap: space.md }}>
          <FieldRow>
            <NumberField
              label="Posição X"
              value={item.position.x}
              unit={u}
              min={-500}
              max={500}
              onCommit={(m) => set({ position: { ...item.position, x: m } })}
              disabled={!editable}
            />
            <NumberField
              label="Posição Y"
              value={item.position.y}
              unit={u}
              min={-500}
              max={500}
              onCommit={(m) => set({ position: { ...item.position, y: m } })}
              disabled={!editable}
            />
          </FieldRow>
          <FieldRow>
            <NumberField
              label="Elevação (base)"
              value={item.elevation}
              unit={u}
              min={0}
              max={10}
              onCommit={(m) => set({ elevation: m })}
              disabled={!editable}
            />
            <NumberField
              label="Rotação"
              kind="angle"
              value={item.rotation}
              onCommit={(n) => set({ rotation: normalizeAngle(n) })}
              disabled={!editable}
              testID="prop-rotation"
            />
          </FieldRow>
        </View>
      </Section>

      {item.sofa && <SofaSection item={item} unit={u} editable={editable} set={set} />}
      {item.cabinetProposal && <CabinetSection item={item} editable={editable} set={set} />}

      <FinishEditor
        finish={item.finish}
        categories={['movel', 'esquadria', 'parede', 'piso']}
        onChange={(finish) => set({ finish })}
        disabled={!editable}
      />
      <Section title="Descrição do acabamento">
        <CommitTextField
          label="Acabamento (descrição)"
          value={item.finishLabel}
          onCommit={(finishLabel) => set({ finishLabel })}
          disabled={!editable}
        />
      </Section>

      <Section title="Informações técnicas">
        <View>
          <InfoRow label="Área ocupada na planta" value={formatArea(area)} />
          {clear.map((c) => (
            <InfoRow key={c.dir} label={`Até a parede (${dirLabel[c.dir]})`} value={formatLength(c.distance, u)} />
          ))}
          {nearest && <InfoRow label={`Objeto mais próximo (${nearest.name})`} value={formatLength(nearest.d, u)} />}
        </View>
      </Section>

      <StatusSection e={item} onChange={(patch) => set(patch, true)} disabled={!editable} />
    </View>
  )
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, minWidth: 120, gap: 2 }}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <AppText variant="body">{value}</AppText>
    </View>
  )
}

function SofaSection({ item, unit, editable, set }: { item: Item; unit: Unit; editable: boolean; set: (p: Partial<Item>) => void }) {
  const s = item.sofa!
  const upd = (patch: Partial<SofaParams>) => set({ sofa: { ...s, ...patch } })
  const hasChaise = s.sofaType === 'L' || s.sofaType === 'chaise'
  const compareTarget = s.sofaType === 'retratil' ? 'sofa_l' : 'sofa_retratil'
  return (
    <Section title="Simulador de sofá" right={<Badge tone="planned" label={SOFA_TYPE_LABEL[s.sofaType]} />}>
      <View style={{ gap: space.md }}>
        <FieldRow>
          <SelectField<SofaParams['sofaType']>
            label="Tipo"
            value={s.sofaType}
            disabled={!editable}
            testID="sofa-type"
            options={Object.entries(SOFA_TYPE_LABEL).map(([value, label]) => ({ value: value as SofaParams['sofaType'], label }))}
            onChange={(t) => {
              const patch: Partial<SofaParams> = { sofaType: t }
              if ((t === 'L' || t === 'chaise') && s.chaiseLength <= item.depth) patch.chaiseLength = Math.max(1.55, item.depth + 0.5)
              if (t === 'retratil') patch.closedDepth = item.depth
              upd(patch)
            }}
          />
          <NumberField
            label="Lugares"
            kind="count"
            value={s.seats}
            min={1}
            max={8}
            onCommit={(n) => upd({ seats: Math.round(n) })}
            disabled={!editable}
          />
        </FieldRow>
        <FieldRow>
          <NumberField
            label="Largura dos braços"
            value={s.armWidth}
            unit={unit}
            min={0}
            max={0.6}
            onCommit={(m) => upd({ armWidth: m })}
            disabled={!editable}
          />
          <CommitTextField label="Tecido" value={s.fabric} onCommit={(fabric) => upd({ fabric })} disabled={!editable} />
        </FieldRow>
        {hasChaise && (
          <FieldRow>
            <NumberField
              label="Comprimento da chaise"
              value={s.chaiseLength}
              unit={unit}
              min={0}
              max={4}
              onCommit={(m) => upd({ chaiseLength: m })}
              disabled={!editable}
            />
            <SelectField<SofaParams['chaiseSide']>
              label="Lado da chaise"
              value={s.chaiseSide}
              disabled={!editable}
              options={[
                { value: 'esquerda', label: 'Esquerda (de quem senta)' },
                { value: 'direita', label: 'Direita (de quem senta)' },
              ]}
              onChange={(chaiseSide) => upd({ chaiseSide })}
            />
          </FieldRow>
        )}
        {s.sofaType === 'retratil' && (
          <>
            <FieldRow>
              <NumberField
                label="Profundidade fechado"
                value={s.closedDepth}
                unit={unit}
                min={0.3}
                max={3}
                onCommit={(m) => set({ depth: m, sofa: { ...s, closedDepth: m } })}
                disabled={!editable}
              />
              <NumberField
                label="Profundidade aberto"
                value={s.openDepth}
                unit={unit}
                min={0.3}
                max={4}
                onCommit={(m) => upd({ openDepth: m })}
                disabled={!editable}
              />
            </FieldRow>
            <Segmented
              accessibilityLabel="Configuração do retrátil"
              value={s.retractState}
              disabled={!editable}
              options={[
                { value: 'fechado', label: 'Fechado' },
                { value: 'parcial', label: 'Parcial' },
                { value: 'aberto', label: 'Aberto' },
              ]}
              onChange={(retractState) => upd({ retractState })}
            />
          </>
        )}
        <Button
          variant="secondary"
          size="sm"
          label={`Adicionar ${compareTarget === 'sofa_l' ? 'sofá em L' : 'sofá retrátil'} para comparação`}
          onPress={() => {
            const entry = CATALOG.find((c) => c.id === compareTarget)
            if (entry)
              addCatalogItem(entry, {
                name: `${compareTarget === 'sofa_l' ? 'Sofá em L' : 'Sofá retrátil'} (comparação)`,
                position: { x: item.position.x + 0.3, y: item.position.y + 0.3 },
                rotation: item.rotation,
              })
          }}
        />
        <AppText variant="caption" tone="muted">
          Use Visível/Oculto para alternar entre as opções e confira as distâncias até as paredes nas informações técnicas.
        </AppText>
      </View>
    </Section>
  )
}

function CabinetSection({ item, editable, set }: { item: Item; editable: boolean; set: (p: Partial<Item>) => void }) {
  const c = item.cabinetProposal!
  const upd = (patch: Partial<typeof c>) => set({ cabinetProposal: { ...c, ...patch } })
  return (
    <Section title="Proposta: cristaleira" right={c.enabled ? <Badge tone="proposal" label="Proposta futura" /> : undefined}>
      <View style={{ gap: space.sm }}>
        <SwitchRow
          label="Simular transformação em cristaleira"
          value={c.enabled}
          onChange={(b) => upd({ enabled: b })}
          disabled={!editable}
        />
        {c.enabled && (
          <>
            <SwitchRow label="Porta de vidro" value={c.glassDoor} onChange={(b) => upd({ glassDoor: b })} disabled={!editable} />
            <SwitchRow label="Iluminação LED" value={c.led} onChange={(b) => upd({ led: b })} disabled={!editable} />
            <Segmented
              accessibilityLabel="Posicionamento"
              value={c.orientation}
              disabled={!editable}
              options={[
                { value: 'vertical', label: 'Vertical' },
                { value: 'horizontal', label: 'Horizontal' },
              ]}
              onChange={(orientation) => upd({ orientation })}
            />
            <FieldRow>
              <NumberField
                label="Livros"
                kind="count"
                value={c.books}
                min={0}
                max={60}
                onCommit={(n) => upd({ books: Math.round(n) })}
                disabled={!editable}
              />
              <NumberField
                label="Taças e copos"
                kind="count"
                value={c.glasses}
                min={0}
                max={60}
                onCommit={(n) => upd({ glasses: Math.round(n) })}
                disabled={!editable}
              />
            </FieldRow>
          </>
        )}
      </View>
    </Section>
  )
}
