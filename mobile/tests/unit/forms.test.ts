import { alternativeSchema, newProjectSchema, projectInfoSchema } from '@/schemas/projectForms'
import { pendingList } from '@/features/pending'
import { createResidenceProject } from '@shared/domain/seed'

describe('validação de formulários', () => {
  it('exige nome do projeto', () => {
    expect(newProjectSchema.safeParse({ name: '   ', template: 'vazio' }).success).toBe(false)
    expect(newProjectSchema.safeParse({ name: 'Casa', template: 'residencia' }).success).toBe(true)
    expect(projectInfoSchema.safeParse({ name: 'x'.repeat(81), description: '' }).success).toBe(false)
    expect(alternativeSchema.safeParse({ label: '' }).success).toBe(false)
  })
})

describe('pendências', () => {
  it('lista pé-direito e elementos provisórios da residência', () => {
    const list = pendingList(createResidenceProject())
    expect(list[0].name).toBe('Pé-direito')
    expect(list.some((e) => e.name === 'Mesa de jantar' && e.text.includes('altura'))).toBe(true)
  })
})
