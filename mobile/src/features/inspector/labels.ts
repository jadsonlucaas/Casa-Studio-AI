import type { Confirmation, Existence } from '@shared/domain/schema'

export const SOURCE_LABEL: Record<string, string> = {
  informado_usuario: 'Informado pelo usuário',
  fotografia: 'Observado nas fotografias',
  estimativa: 'Estimativa',
  biblioteca: 'Biblioteca',
  criado_usuario: 'Criado no editor',
  importado: 'Importado',
}

export const FIELD_LABEL: Record<string, string> = {
  width: 'largura',
  depth: 'profundidade',
  height: 'altura',
  thickness: 'espessura',
  elevation: 'elevação',
  offset: 'posição na parede',
}

export const CONFIRMATION_OPTIONS: { value: Confirmation; label: string }[] = [
  { value: 'confirmado', label: 'Confirmada' },
  { value: 'estimado', label: 'Estimada' },
  { value: 'pendente', label: 'Pendente' },
]

export const EXISTENCE_OPTIONS: { value: Existence; label: string }[] = [
  { value: 'existente', label: 'Existente' },
  { value: 'planejado', label: 'Planejado' },
]

export const OPENING_KIND_LABEL = { door: 'Porta', window: 'Janela', opening: 'Passagem' } as const
