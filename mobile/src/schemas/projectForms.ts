import { z } from 'zod'

/** Validação dos formulários de projeto (React Hook Form + Zod). */
export const projectNameSchema = z.string().trim().min(1, 'Informe um nome.').max(80, 'Use até 80 caracteres.')

export const newProjectSchema = z.object({
  name: projectNameSchema,
  template: z.enum(['residencia', 'vazio']),
})
export type NewProjectForm = z.infer<typeof newProjectSchema>

export const projectInfoSchema = z.object({
  name: projectNameSchema,
  description: z.string().max(500, 'Use até 500 caracteres.'),
})
export type ProjectInfoForm = z.infer<typeof projectInfoSchema>

export const alternativeSchema = z.object({
  label: z.string().trim().min(1, 'Dê um nome à alternativa.').max(40, 'Use até 40 caracteres.'),
})
export type AlternativeForm = z.infer<typeof alternativeSchema>
