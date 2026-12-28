import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for pet sitting (M08-F11): care at the owner's home. Money is whole paise. */

export const sittingSettings = z.object({
  /** A sitter answers, and the owner then pays, within this time. */
  replyHours: z.number().int().min(1).max(72).default(12),
  payHours: z.number().int().min(1).max(72).default(12),
  /** Cancelling earlier than this gives everything back. Later, one visit is kept. */
  freeCancelDays: z.number().int().min(0).max(60).default(3),
  /** The sitter sees the door code from this long before a visit until its end. */
  codeMinutesBefore: z.number().int().min(5).max(240).default(30),
  /** Our team is told when nobody checked in this long after the start of a visit. */
  lateMinutes: z.number().int().min(5).max(240).default(30),
})
export const sittingSettingFields: SettingField<keyof z.infer<typeof sittingSettings>>[] = [
  { key: 'replyHours', label: 'Time to answer (hours)', kind: 'count', min: 1, max: 72 },
  { key: 'payHours', label: 'Time to pay (hours)', kind: 'count', min: 1, max: 72 },
  { key: 'freeCancelDays', label: 'Free cancelling until (days before)', kind: 'count', max: 60, note: 'Later, one visit is kept.' },
  { key: 'codeMinutesBefore', label: 'Door code shown (minutes before)', kind: 'count', min: 5, max: 240, note: 'Until the end of the visit.' },
  { key: 'lateMinutes', label: 'Our team is told when late (minutes)', kind: 'count', min: 5, max: 240 },
]
