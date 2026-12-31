import { z } from 'zod'
import { appointmentModes, healthcareStates } from './index'

/** What the owner of a clinic reads about its past appointments and what each one brought. Never sent to customers. */
const paise = z.number().int()

export const historyViews = ['all', 'completed', 'missed'] as const
export type HistoryView = (typeof historyViews)[number]
/** The days are Indian days of the appointment. Left out: no limit on that side. */
export const listHistorySchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    /** "missed": cancelled, rejected, expired or did not come. */
    view: z.enum(historyViews).default('all'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
  })
  .refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], message: 'The end is before the start.' })
export type ListHistory = z.infer<typeof listHistorySchema>

const money = {
  /** The own price of the clinic, with the coupon that the platform pays, or the late fee that was kept. */
  feesPaise: paise,
  commissionPaise: paise,
  /** Fees less commission. */
  earnedPaise: paise,
  /** The part of it that the clinic took itself. The rest went to, or came out of, the balance. */
  collectedPaise: paise,
  /** What it changed in the balance. Below zero: commission on money that the clinic took itself. */
  balancePaise: paise,
}
export const historyItemSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(healthcareStates),
  mode: z.enum(appointmentModes),
  /** The doctor or service. */
  title: z.string(),
  patient: z.object({ name: z.string(), age: z.number().int() }),
  startAt: z.iso.datetime(),
  reason: z.string(),
  /** "cash", "upi" or "card" when the clinic took money. */
  collectedBy: z.string(),
  ...money,
})
export type HistoryItemDto = z.infer<typeof historyItemSchema>
export const historySchema = z.object({
  /** For all days asked for, whatever the view and page. */
  totals: z.object({ completed: z.number().int(), missed: z.number().int(), ...money }),
  items: z.array(historyItemSchema),
  hasMore: z.boolean(),
})
export type HistoryDto = z.infer<typeof historySchema>
