import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Alert, FlatList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Copy, FolderOpen, GitBranch, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react-native'
import { AppText, Badge, Button, Card, ErrorState, IconButton, ListRow, Segmented, Sheet, Skeleton, TextField } from '@/components/ui'
import {
  createLayoutAlternative,
  createNewProject,
  duplicateProject,
  openProjectById,
  removeProject,
  renameProject,
} from '@/features/projects/projectService'
import { getRepository, type ProjectSummary } from '@/services/persistence'
import { alternativeSchema, newProjectSchema, projectInfoSchema, type AlternativeForm, type NewProjectForm } from '@/schemas/projectForms'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { radius, space, useTheme } from '@/theme'

/** Grava alterações pendentes antes de listar, para que a lista reflita o estado atual. */
async function loadProjects() {
  await useProjectStore.getState().saveNow()
  return getRepository().list()
}

type Mode = { kind: 'actions' | 'rename' | 'alternative'; project: ProjectSummary } | { kind: 'new' } | null

/** Gerenciamento de projetos: abrir, criar, renomear, duplicar, alternativas de layout e excluir. */
export default function ProjectsScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const currentId = useProjectStore((s) => s.project?.id)
  const [list, setList] = useState<ProjectSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>(null)
  const toast = useUIStore((s) => s.toast)

  const refresh = useCallback(async () => {
    try {
      const rows = await loadProjects()
      setError(null)
      setList(rows)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    let alive = true
    loadProjects().then(
      (rows) => alive && setList(rows),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      alive = false
    }
  }, [])

  const guard = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) toast(ok, 'sucesso')
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'erro')
    }
    setMode(null)
    await refresh()
  }

  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={list ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{
          padding: space.lg,
          gap: space.sm,
          paddingBottom: insets.bottom + 96,
          maxWidth: 760,
          width: '100%',
          alignSelf: 'center',
        }}
        ListHeaderComponent={
          <AppText variant="footnote" tone="muted" style={{ marginBottom: space.sm }}>
            Os projetos ficam salvos neste aparelho. Alternativas de layout são cópias vinculadas: o original não muda.
          </AppText>
        }
        ListEmptyComponent={
          list === null ? (
            <View style={{ gap: space.sm }}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={64} />
              ))}
            </View>
          ) : undefined
        }
        renderItem={({ item: p }) => {
          const current = p.id === currentId
          return (
            <Card padded={false} style={current ? { borderColor: colors.accent, borderWidth: 1.5 } : undefined}>
              <ListRow
                title={p.name}
                subtitle={`${p.itemCount} objeto(s) · ${new Date(p.updatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`}
                left={current ? <CheckCircle2 size={20} color={colors.accent} /> : <FolderOpen size={20} color={colors.textMuted} />}
                right={
                  <View style={styles.right}>
                    {p.parentProjectId ? <Badge tone="accent" label={p.layoutLabel} /> : null}
                    <IconButton
                      icon={MoreHorizontal}
                      label={`Ações de ${p.name}`}
                      onPress={() => setMode({ kind: 'actions', project: p })}
                    />
                  </View>
                }
                divider={false}
                onPress={() =>
                  void guard(async () => {
                    await openProjectById(p.id)
                    router.back()
                  })
                }
                accessibilityHint="Abre este projeto"
              />
            </Card>
          )
        }}
      />
      <View style={[styles.fab, { bottom: insets.bottom + space.lg }]}>
        <Button icon={Plus} label="Novo projeto" onPress={() => setMode({ kind: 'new' })} testID="new-project" />
      </View>

      <Sheet visible={mode?.kind === 'actions'} title={mode && 'project' in mode ? mode.project.name : ''} onClose={() => setMode(null)}>
        {mode?.kind === 'actions' && (
          <View style={{ marginHorizontal: -space.xl }}>
            <ListRow
              icon={FolderOpen}
              title="Abrir"
              onPress={() =>
                void guard(async () => {
                  await openProjectById(mode.project.id)
                  router.back()
                })
              }
            />
            <ListRow icon={Pencil} title="Renomear" onPress={() => setMode({ kind: 'rename', project: mode.project })} />
            <ListRow
              icon={Copy}
              title="Duplicar"
              onPress={() => void guard(() => duplicateProject(mode.project.id), 'Projeto duplicado.')}
            />
            <ListRow
              icon={GitBranch}
              title="Criar alternativa de layout"
              subtitle="Cópia vinculada; o original não é alterado"
              onPress={() => setMode({ kind: 'alternative', project: mode.project })}
            />
            <ListRow
              icon={Trash2}
              title="Excluir"
              destructive
              divider={false}
              onPress={() =>
                Alert.alert(
                  'Excluir projeto?',
                  `"${mode.project.name}" e as fotografias dele serão apagados deste aparelho. Esta ação não pode ser desfeita. Exporte antes se quiser um backup.`,
                  [
                    { text: 'Cancelar', style: 'cancel' },
                    {
                      text: 'Excluir',
                      style: 'destructive',
                      onPress: () => void guard(() => removeProject(mode.project.id), 'Projeto excluído.'),
                    },
                  ],
                )
              }
            />
          </View>
        )}
      </Sheet>

      {mode?.kind === 'rename' && (
        <RenameSheet
          project={mode.project}
          onClose={() => setMode(null)}
          onSave={(name) => void guard(() => renameProject(mode.project.id, name), 'Projeto renomeado.')}
        />
      )}
      {mode?.kind === 'alternative' && (
        <AlternativeSheet
          project={mode.project}
          onClose={() => setMode(null)}
          onSave={(label) =>
            void guard(async () => {
              await createLayoutAlternative(mode.project.id, label)
              router.back()
            }, 'Alternativa criada e aberta.')
          }
        />
      )}
      {mode?.kind === 'new' && (
        <NewProjectSheet
          onClose={() => setMode(null)}
          onSave={(v) =>
            void guard(async () => {
              await createNewProject(v.name, v.template)
              router.back()
            }, 'Projeto criado.')
          }
        />
      )}
    </View>
  )
}

function RenameSheet({ project, onClose, onSave }: { project: ProjectSummary; onClose: () => void; onSave: (name: string) => void }) {
  const { control, handleSubmit } = useForm<{ name: string; description: string }>({
    resolver: zodResolver(projectInfoSchema),
    defaultValues: { name: project.name, description: '' },
  })
  return (
    <Sheet visible title="Renomear projeto" onClose={onClose}>
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField label="Nome" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} autoFocus />
        )}
      />
      <Button label="Salvar" onPress={() => void handleSubmit((v) => onSave(v.name))()} />
    </Sheet>
  )
}

function AlternativeSheet({ project, onClose, onSave }: { project: ProjectSummary; onClose: () => void; onSave: (label: string) => void }) {
  const { control, handleSubmit } = useForm<AlternativeForm>({
    resolver: zodResolver(alternativeSchema),
    defaultValues: { label: 'Alternativa A' },
  })
  return (
    <Sheet visible title="Nova alternativa de layout" onClose={onClose}>
      <AppText variant="footnote" tone="muted">
        Será criada uma cópia de “{project.name}” para testar outro arranjo. O projeto original continua igual.
      </AppText>
      <Controller
        control={control}
        name="label"
        render={({ field, fieldState }) => (
          <TextField
            label="Nome da alternativa"
            value={field.value}
            onChangeText={field.onChange}
            error={fieldState.error?.message}
            autoFocus
          />
        )}
      />
      <Button label="Criar e abrir" onPress={() => void handleSubmit((v) => onSave(v.label))()} />
    </Sheet>
  )
}

function NewProjectSheet({ onClose, onSave }: { onClose: () => void; onSave: (v: NewProjectForm) => void }) {
  const { control, handleSubmit } = useForm<NewProjectForm>({
    resolver: zodResolver(newProjectSchema),
    defaultValues: { name: '', template: 'vazio' },
  })
  return (
    <Sheet visible title="Novo projeto" onClose={onClose}>
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField
            label="Nome do projeto"
            value={field.value}
            onChangeText={field.onChange}
            error={fieldState.error?.message}
            placeholder="Ex.: Apartamento novo"
            autoFocus
            testID="new-project-name"
          />
        )}
      />
      <Controller
        control={control}
        name="template"
        render={({ field }) => (
          <View style={{ gap: space.xs }}>
            <AppText variant="label" tone="muted">
              Começar com
            </AppText>
            <Segmented
              accessibilityLabel="Modelo do projeto"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'vazio', label: 'Planta vazia' },
                { value: 'residencia', label: 'Minha residência' },
              ]}
            />
          </View>
        )}
      />
      <View style={[styles.note]}>
        <AppText variant="caption" tone="muted">
          “Minha residência” recria a planta cadastrada (sala 3,00 × 3,80 m e cozinha 3,00 × 3,30 m), com os mesmos itens provisórios
          marcados.
        </AppText>
      </View>
      <Button label="Criar projeto" onPress={() => void handleSubmit(onSave)()} testID="create-project" />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  fab: { position: 'absolute', right: space.lg, left: space.lg, alignItems: 'center' },
  note: { borderRadius: radius.md },
})
