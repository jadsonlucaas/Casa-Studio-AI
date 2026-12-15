import { router } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Cloud, Download, FolderOpen, Info, ListTree, Upload } from 'lucide-react-native'
import { polygonArea } from '@shared/domain/geometry'
import type { Confirmation, Unit } from '@shared/domain/schema'
import { formatArea } from '@shared/domain/units'
import {
  AppText,
  Badge,
  Button,
  Card,
  FieldRow,
  ListRow,
  NumberField,
  Section,
  Segmented,
  SelectField,
  SwitchRow,
  TextField,
  ToastHost,
} from '@/components/ui'
import { exportCurrentProject, importProjectFromPicker } from '@/features/projects/fileActions'
import { pendingList } from '@/features/pending'
import { useResponsive } from '@/hooks/useResponsive'
import { projectInfoSchema, type ProjectInfoForm } from '@/schemas/projectForms'
import { usePrefsStore, type ThemePreference } from '@/stores/prefsStore'
import { useProjectStore } from '@/stores/projectStore'
import { syncLabel, useSyncStore } from '@/services/sync/syncService'
import { space, useTheme } from '@/theme'

/** Projeto: dados gerais, pavimento, preferências da planta, pendências, backup e aparência. */
export default function ProjectScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { isTablet } = useResponsive()
  const project = useProjectStore((s) => s.project)
  const apply = useProjectStore((s) => s.apply)
  const theme = usePrefsStore((s) => s.theme)
  const setTheme = usePrefsStore((s) => s.setTheme)
  const hapticsOn = usePrefsStore((s) => s.haptics)
  const setHaptics = usePrefsStore((s) => s.setHaptics)
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const pending = useMemo(() => (project ? pendingList(project) : []), [project])
  const syncStatus = useSyncStore((st) => st.status)
  const syncEmail = useSyncStore((st) => st.email)
  const syncPending = useSyncStore((st) => st.pending)
  const syncText = syncLabel(syncStatus, syncEmail, syncPending)

  const { control, handleSubmit, reset, formState } = useForm<ProjectInfoForm>({
    resolver: zodResolver(projectInfoSchema),
    defaultValues: { name: project?.name ?? '', description: project?.description ?? '' },
  })
  useEffect(() => {
    if (project) reset({ name: project.name, description: project.description })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, project?.name, project?.description])

  if (!project) return null
  const floor = project.floors[0]
  const s = project.settings
  const totalArea = project.rooms.reduce((acc, r) => acc + polygonArea(r.polygon), 0)
  const setSettings = (patch: Partial<typeof s>) => apply((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
  const saveInfo = handleSubmit((v) => apply((p) => ({ ...p, name: v.name.trim(), description: v.description })))

  const run = async (kind: 'export' | 'import') => {
    setBusy(kind)
    try {
      if (kind === 'export') await exportCurrentProject()
      else await importProjectFromPicker()
    } finally {
      setBusy(null)
    }
  }

  const left = (
    <>
      <Section title="Projeto" right={<Badge tone="accent" label={project.layout.label} />}>
        <View style={{ gap: space.md }}>
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <TextField
                label="Nome"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={() => void saveInfo()}
                error={fieldState.error?.message}
                returnKeyType="done"
                testID="project-name"
              />
            )}
          />
          <Controller
            control={control}
            name="description"
            render={({ field, fieldState }) => (
              <TextField
                label="Descrição"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={() => void saveInfo()}
                error={fieldState.error?.message}
                multiline
                style={{ minHeight: 72, textAlignVertical: 'top' }}
              />
            )}
          />
          {formState.errors.name ? null : (
            <AppText variant="caption" tone="muted">
              {project.rooms.length} ambiente(s) · {formatArea(totalArea)} · {project.items.length} objeto(s) ·{' '}
              {project.referenceImages.length} foto(s)
            </AppText>
          )}
          <Button
            variant="secondary"
            icon={FolderOpen}
            label="Gerenciar projetos e alternativas"
            onPress={() => router.push('/projects')}
            testID="manage-projects"
          />
          <Button variant="secondary" icon={Cloud} label={`Conta e sincronização · ${syncText}`} onPress={() => router.push('/account')} testID="open-account" />
        </View>
      </Section>

      <Section title="Pavimento">
        <View style={{ gap: space.md }}>
          <FieldRow>
            <NumberField
              label={`Pé-direito${floor.ceilingHeightConfirmation !== 'confirmado' ? ' (provisório)' : ''}`}
              value={floor.ceilingHeight}
              unit={s.unit}
              min={1.8}
              max={10}
              onCommit={(m) => apply((p) => ({ ...p, floors: p.floors.map((f, i) => (i === 0 ? { ...f, ceilingHeight: m } : f)) }))}
            />
            <SelectField<Confirmation>
              label="Situação"
              value={floor.ceilingHeightConfirmation}
              options={[
                { value: 'confirmado', label: 'Confirmado' },
                { value: 'estimado', label: 'Estimado' },
                { value: 'pendente', label: 'Pendente' },
              ]}
              onChange={(c) =>
                apply((p) => ({ ...p, floors: p.floors.map((f, i) => (i === 0 ? { ...f, ceilingHeightConfirmation: c } : f)) }))
              }
            />
          </FieldRow>
        </View>
      </Section>

      <Section title="Planta">
        <View style={{ gap: space.md }}>
          <Segmented<Unit>
            accessibilityLabel="Unidade de medida"
            value={s.unit}
            options={[
              { value: 'm', label: 'Metros' },
              { value: 'cm', label: 'Centímetros' },
              { value: 'mm', label: 'Milímetros' },
            ]}
            onChange={(unit) => setSettings({ unit })}
          />
          <SelectField
            label="Grade de encaixe"
            value={String(s.gridSize)}
            options={['0.01', '0.05', '0.1', '0.25', '0.5'].map((v) => ({
              value: v,
              label: `${(Number(v) * 100).toLocaleString('pt-BR')} cm`,
            }))}
            onChange={(v) => setSettings({ gridSize: Number(v) })}
          />
          <SwitchRow
            label="Encaixe automático"
            description="Na grade, nas faces das paredes e alinhado a outros objetos."
            value={s.snap}
            onChange={(snap) => setSettings({ snap })}
          />
          <SwitchRow
            label="Bloquear estrutura"
            description="Impede alterar paredes, portas, janelas e ambientes."
            value={s.structureLocked}
            onChange={(structureLocked) => setSettings({ structureLocked })}
            testID="structure-lock"
          />
          <FieldRow>
            <NumberField
              label="Espessura padrão de parede"
              value={s.defaultWallThickness}
              unit={s.unit}
              min={0.02}
              max={1}
              onCommit={(m) => setSettings({ defaultWallThickness: m })}
            />
            <NumberField
              label="Altura padrão de parede"
              value={s.defaultWallHeight}
              unit={s.unit}
              min={0.5}
              max={10}
              onCommit={(m) => setSettings({ defaultWallHeight: m })}
            />
          </FieldRow>
        </View>
      </Section>
    </>
  )

  const right = (
    <>
      <Section title="Legenda">
        <View style={{ gap: space.sm }}>
          <Legend color={colors.ink} dashed={false} label="Existente com medidas confirmadas" />
          <Legend color={colors.planned} dashed label="Planejado (simulação, ainda não existe)" />
          <Legend color={colors.provisional} dashed label="Provisório (medida ou posição a confirmar)" />
          <Legend color={colors.proposal} dashed label="Proposta futura (cristaleira)" />
        </View>
      </Section>

      <Section title={`Medidas pendentes (${pending.length})`}>
        {pending.length === 0 ? (
          <AppText variant="footnote" tone="muted">
            Todas as medidas estão confirmadas.
          </AppText>
        ) : (
          <View style={{ marginHorizontal: -space.lg, marginVertical: -space.sm }}>
            {pending.slice(0, 40).map((e, i) => (
              <ListRow
                key={`${e.name}-${i}`}
                icon={AlertTriangle}
                iconColor={colors.provisional}
                title={e.name}
                subtitle={e.text}
                chevron={!!e.ref}
                divider={i < Math.min(pending.length, 40) - 1}
                onPress={
                  e.ref ? () => router.push({ pathname: '/element/[type]/[id]', params: { type: e.ref!.type, id: e.ref!.id } }) : undefined
                }
              />
            ))}
          </View>
        )}
      </Section>

      <Section title="Navegação acessível">
        <ListRow
          icon={ListTree}
          title="Lista de elementos"
          subtitle="Ambientes, paredes, aberturas, móveis e medições"
          chevron
          divider={false}
          onPress={() => router.push('/elements')}
          testID="open-elements"
        />
      </Section>

      <Section title="Backup e troca com o computador">
        <View style={{ gap: space.md }}>
          <AppText variant="footnote" tone="muted">
            O arquivo .casa.json é o mesmo da versão web: exporte aqui e importe no computador, ou o contrário. As fotografias vão junto.
          </AppText>
          <FieldRow>
            <Button
              style={{ flex: 1 }}
              icon={Upload}
              label="Exportar"
              onPress={() => void run('export')}
              loading={busy === 'export'}
              disabled={!!busy}
              testID="export"
            />
            <Button
              style={{ flex: 1 }}
              variant="secondary"
              icon={Download}
              label="Importar"
              onPress={() => void run('import')}
              loading={busy === 'import'}
              disabled={!!busy}
              testID="import"
            />
          </FieldRow>
        </View>
      </Section>

      <Section title="Aparência e interação">
        <View style={{ gap: space.md }}>
          <Segmented<ThemePreference>
            accessibilityLabel="Tema"
            value={theme}
            options={[
              { value: 'system', label: 'Sistema' },
              { value: 'light', label: 'Claro' },
              { value: 'dark', label: 'Escuro' },
            ]}
            onChange={setTheme}
          />
          <SwitchRow label="Vibração ao selecionar" value={hapticsOn} onChange={setHaptics} />
        </View>
      </Section>

      <Card padded={false}>
        <ListRow
          icon={Info}
          title="Sobre e privacidade"
          subtitle="Versão, ambiente e onde ficam seus dados"
          chevron
          divider={false}
          onPress={() => router.push('/about')}
        />
      </Card>
    </>
  )

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxxl }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {isTablet ? (
          <View style={styles.columns}>
            <View style={styles.col}>{left}</View>
            <View style={styles.col}>{right}</View>
          </View>
        ) : (
          <View style={{ gap: space.xl }}>
            {left}
            {right}
          </View>
        )}
      </ScrollView>
      <ToastHost />
    </View>
  )
}

function Legend({ color, dashed, label }: { color: string; dashed: boolean; label: string }) {
  return (
    <View style={styles.legend}>
      <View style={[styles.legendBox, { borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }]} />
      <AppText variant="footnote">{label}</AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  content: { padding: space.lg, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.xl },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  legendBox: { width: 22, height: 14, borderWidth: 2, borderRadius: 3 },
})
