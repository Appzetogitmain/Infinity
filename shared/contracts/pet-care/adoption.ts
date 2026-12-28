import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for adoption (M08-F10). An application is not an order: no money is involved. */

export const adoptionSettings = z.object({
  /** The shelter gives the first answer within this time. After it our team is told. */
  answerDays: z.number().int().min(1).max(30).default(3),
  /** The agreement is signed within this time after the approval. */
  signDays: z.number().int().min(1).max(60).default(7),
  minAge: z.number().int().min(18).max(30).default(18),
})
export const adoptionSettingFields: SettingField<keyof z.infer<typeof adoptionSettings>>[] = [
  { key: 'answerDays', label: 'First answer of the shelter (days)', kind: 'count', min: 1, max: 30 },
  { key: 'signDays', label: 'Time to sign the agreement (days)', kind: 'count', min: 1, max: 60 },
  { key: 'minAge', label: 'Youngest age to adopt', kind: 'count', min: 18, max: 30 },
]
