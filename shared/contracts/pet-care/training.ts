import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for pet training (M08-F07): the plan after an assessment, its skills and homework. Money is whole paise. */

export const trainingSettings = z.object({
  /** Lessons an owner may miss without losing one. */
  freeMisses: z.number().int().min(0).max(5).default(1),
})
export const trainingSettingFields: SettingField<keyof z.infer<typeof trainingSettings>>[] = [
  { key: 'freeMisses', label: 'Missed lessons that cost nothing', kind: 'count', max: 5, note: 'In each plan. After that a missed lesson is used up.' },
]
