import { StyleSheet, View } from 'react-native'
import { CheckCheck, Eye, EyeOff, Lock, LockOpen } from 'lucide-react-native'
import { finishFrom, getMaterial, MATERIALS, type MaterialCategory } from '@shared/domain/materials'
import { normalizeAngle } from '@shared/domain/geometry'
import { isEditable, type EntityRef } from '@shared/domain/operations'
import { isProvisional, type Existence, type Finish, type Project, type Verification } from '@shared/domain/schema'
import { AppText, Badge, Button, ColorField, FieldRow, NumberField, Section, Segmented, SelectField } from '@/components/ui'
import { ensureEditable } from '@/features/editor/selectionActions'
import { useProjectStore } from '@/stores/projectStore'
import { radius, space, useTheme } from '@/theme'
import { CONFIRMATION_OPTIONS, EXISTENCE_OPTIONS, FIELD_LABEL, SOURCE_LABEL } from './labels'

/** Aplica uma operação respeitando bloqueios (individual e da estrutura). */
export function useApply(ref: EntityRef) {
  const apply = useProjectStore((s) => s.apply)
  return (fn: (p: Project) => Project, opts?: { allowLocked?: boolean }) => {
    if (!opts?.allowLocked && !ensureEditable(ref)) return
    apply(fn)
  }
}

export function useEditable(ref: EntityRef) {
  return useProjectStore((s) => (s.project ? isEditable(s.project, ref) : false))
}

type Tracked = { status: Existence; verification: Verification; source: string; createdAt: string; updatedAt: string }

/** Situação (existente/planejado), confirmação de medidas e posição, origem e pendências. */
export function StatusSection({
  e,
  onChange,
  disabled,
}: {
  e: Tracked
  onChange: (patch: { status?: Existence; verification?: Verification }) => void
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const v = e.verification
  const prov = isProvisional(e)
  return (
    <Section
      title="Situação e origem"
      right={
        <View style={styles.badges}>
          {e.status === 'existente' ? <Badge tone="existing" label="Existente" /> : <Badge tone="planned" label="Planejado" />}
          {prov && <Badge tone="provisional" label="Provisório" />}
        </View>
      }
    >
      <View style={{ gap: space.md }}>
        <Segmented
          accessibilityLabel="Categoria"
          value={e.status}
          options={EXISTENCE_OPTIONS}
          onChange={(s) => onChange({ status: s })}
          disabled={disabled}
        />
        <FieldRow>
          <SelectField
            label="Medidas"
            value={v.dimensions}
            options={CONFIRMATION_OPTIONS}
            onChange={(d) => onChange({ verification: { ...v, dimensions: d } })}
            disabled={disabled}
          />
          <SelectField
            label="Posição"
            value={v.position}
            options={CONFIRMATION_OPTIONS}
            onChange={(d) => onChange({ verification: { ...v, position: d } })}
            disabled={disabled}
          />
        </FieldRow>
        {v.pendingFields.length > 0 && (
          <View style={[styles.note, { backgroundColor: colors.provisionalSoft }]}>
            <AppText variant="footnote" tone="provisional">
              Pendentes: {v.pendingFields.map((f) => FIELD_LABEL[f] ?? f).join(', ')}
            </AppText>
          </View>
        )}
        {v.note ? (
          <AppText variant="footnote" tone="muted">
            {v.note}
          </AppText>
        ) : null}
        {prov && (
          <Button
            variant="secondary"
            size="sm"
            icon={CheckCheck}
            label="Marcar medidas e posição como confirmadas"
            disabled={disabled}
            onPress={() => onChange({ verification: { ...v, dimensions: 'confirmado', position: 'confirmado', pendingFields: [] } })}
          />
        )}
        <AppText variant="caption" tone="subtle">
          Origem: {SOURCE_LABEL[e.source] ?? e.source} · atualizado em {new Date(e.updatedAt).toLocaleString('pt-BR')}
        </AppText>
      </View>
    </Section>
  )
}

/** Material, cor, brilho, opacidade e textura (mesmos parâmetros da web). */
export function FinishEditor({
  finish,
  categories,
  onChange,
  disabled,
  title = 'Material e acabamento',
}: {
  finish: Finish
  categories: MaterialCategory[]
  onChange: (f: Finish) => void
  disabled?: boolean
  title?: string
}) {
  const opts = MATERIALS.filter((m) => categories.includes(m.category)).map((m) => ({ value: m.id, label: m.name, color: m.color }))
  if (!opts.some((o) => o.value === finish.materialId)) {
    const m = getMaterial(finish.materialId)
    opts.unshift({ value: finish.materialId, label: m.name, color: m.color })
  }
  return (
    <Section title={title}>
      <View style={{ gap: space.md }}>
        <SelectField
          label="Material"
          value={finish.materialId}
          options={opts}
          searchable
          disabled={disabled}
          onChange={(id) => {
            const d = finishFrom(id)
            onChange({ ...finish, materialId: id, gloss: d.gloss, opacity: d.opacity })
          }}
        />
        <ColorField label="Cor" value={finish.color} onCommit={(c) => onChange({ ...finish, color: c })} disabled={disabled} />
        <FieldRow>
          <NumberField
            label="Brilho (0–1)"
            kind="ratio"
            value={finish.gloss}
            min={0}
            max={1}
            onCommit={(n) => onChange({ ...finish, gloss: n })}
            disabled={disabled}
          />
          <NumberField
            label="Opacidade (0–1)"
            kind="ratio"
            value={finish.opacity}
            min={0.05}
            max={1}
            onCommit={(n) => onChange({ ...finish, opacity: n })}
            disabled={disabled}
          />
        </FieldRow>
        <FieldRow>
          <NumberField
            label="Escala da textura"
            kind="ratio"
            value={finish.textureScale}
            min={0.05}
            max={20}
            onCommit={(n) => onChange({ ...finish, textureScale: n })}
            disabled={disabled}
          />
          <NumberField
            label="Orientação"
            kind="angle"
            value={finish.textureRotation}
            onCommit={(n) => onChange({ ...finish, textureRotation: normalizeAngle(n) })}
            disabled={disabled}
          />
        </FieldRow>
      </View>
    </Section>
  )
}

/** Visibilidade e bloqueio (o bloqueio sempre pode ser alternado). */
export function FlagsRow({
  e,
  onToggle,
}: {
  e: { visible: boolean; locked: boolean }
  onToggle: (k: 'visible' | 'locked', v: boolean) => void
}) {
  return (
    <View style={styles.flags}>
      <Button
        style={{ flex: 1 }}
        size="sm"
        variant="secondary"
        icon={e.visible ? Eye : EyeOff}
        label={e.visible ? 'Visível' : 'Oculto'}
        onPress={() => onToggle('visible', !e.visible)}
      />
      <Button
        style={{ flex: 1 }}
        size="sm"
        variant={e.locked ? 'soft' : 'secondary'}
        icon={e.locked ? Lock : LockOpen}
        label={e.locked ? 'Bloqueado' : 'Desbloqueado'}
        onPress={() => onToggle('locked', !e.locked)}
      />
    </View>
  )
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.info, { borderBottomColor: colors.border }]}>
      <AppText variant="footnote" tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
      <AppText variant="footnote" weight="600" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', gap: space.xs },
  note: { borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xs },
  flags: { flexDirection: 'row', gap: space.sm },
  info: { flexDirection: 'row', paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, gap: space.md },
})
