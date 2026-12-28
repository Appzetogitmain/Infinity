import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for pet insurance (M08-F13). A referral only: no premium, no advice and no payment. */

export const insuranceSettings = z.object({
  /** A lead is deleted this long after it was sent. */
  keepLeadDays: z.number().int().min(30).max(730).default(180),
})
export const insuranceSettingFields: SettingField<keyof z.infer<typeof insuranceSettings>>[] = [
  { key: 'keepLeadDays', label: 'Keep the details that were sent (days)', kind: 'count', min: 30, max: 730 },
]
