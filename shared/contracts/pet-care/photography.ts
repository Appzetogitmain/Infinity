import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for pet photography (M08-F14). Money is whole paise. */

export const photographySettings = z.object({
  /** Paid when the photographer accepts. The rest comes before the files. */
  advanceBps: z.number().int().min(0).max(10_000).default(3_000),
  /** Given back for each day the files are late, and at most in total. */
  lateBps: z.number().int().min(0).max(10_000).default(500),
  maxLateBps: z.number().int().min(0).max(10_000).default(3_000),
  /** Photos are deleted this long after they were delivered. */
  keepDays: z.number().int().min(30).max(3650).default(365),
})
export const photographySettingFields: SettingField<keyof z.infer<typeof photographySettings>>[] = [
  { key: 'advanceBps', label: 'Paid in advance (%)', kind: 'percent' },
  { key: 'lateBps', label: 'Given back for each late day (%)', kind: 'percent' },
  { key: 'maxLateBps', label: 'Given back at most (%)', kind: 'percent' },
  { key: 'keepDays', label: 'Keep the photos (days)', kind: 'count', min: 30, max: 3650 },
]
