import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for livestock services (M08-F15): visits to farm animals by registered vets. Money is whole paise. */

export const livestockSettings = z.object({
  replyMinutes: z.number().int().min(5).max(1440).default(120),
  urgentReplyMinutes: z.number().int().min(5).max(1440).default(20),
})
export const livestockSettingFields: SettingField<keyof z.infer<typeof livestockSettings>>[] = [
  { key: 'replyMinutes', label: 'Time to answer (minutes)', kind: 'count', min: 5, max: 1440 },
  { key: 'urgentReplyMinutes', label: 'Time to answer when urgent (minutes)', kind: 'count', min: 5, max: 1440 },
]
/** The animal helpline of the government of India. Shown when several animals die or fall sick quickly. */
export const ANIMAL_HELPLINE = '1962'
