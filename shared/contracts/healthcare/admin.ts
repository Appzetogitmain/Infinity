import { z } from 'zod'
import { payToSchema } from '../payments'
import { appointmentModes, healthcareStates } from './index'

/** The money and reviews of Healthcare in the admin panel, and the payout requests of clinic owners. */
const paise = z.number().int()

/* ---------- Reports: no names of patients ---------- */

export const reportRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'The end is before the start.' })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= 366 * 86_400_000, { path: ['to'], message: 'Choose at most one year.' })
export type ReportRange = z.infer<typeof reportRangeSchema>

const figures = {
  appointments: z.number().int(),
  /** Fees of completed appointments, before coupons. */
  feesPaise: paise,
  commissionPaise: paise,
  couponPaise: paise,
}
export const healthReportSchema = z.object({
  totals: z.object({ ...figures, refundPaise: paise, cancelled: z.number().int(), noShows: z.number().int(), customers: z.number().int() }),
  /** Only days with completed appointments or a late fee. */
  days: z.array(z.object({ day: z.iso.date(), ...figures })),
  modes: z.array(z.object({ mode: z.enum(appointmentModes), ...figures })),
  places: z.array(z.object({ id: z.uuid(), name: z.string(), city: z.string(), ...figures })),
  /** Doctors, care at home and check-ups. */
  providers: z.array(z.object({ id: z.uuid(), name: z.string(), place: z.string(), ...figures })),
})
export type HealthReport = z.infer<typeof healthReportSchema>

/* ---------- Payments ---------- */

export const paymentViews = ['all', 'online', 'clinic', 'refunded'] as const
export const listPaymentsSchema = z.object({ view: z.enum(paymentViews).default('all') })
/** Who paid, but not for which doctor: that would say something about an illness. */
export const healthPaymentSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  place: z.string(),
  customer: z.string(),
  phone: z.string(),
  status: z.enum(healthcareStates),
  totalPaise: paise,
  couponPaise: paise,
  /** Through the app or the wallet. */
  onlinePaise: paise,
  /** Taken by the clinic, and how. */
  collectedPaise: paise,
  collectedBy: z.string(),
  refundPaise: paise,
  commissionPaise: paise,
  createdAt: z.iso.datetime(),
})
export type HealthPaymentDto = z.infer<typeof healthPaymentSchema>

/* ---------- Settlements and payout requests ---------- */

export const settlementSchema = z.object({
  ownerId: z.uuid(),
  name: z.string(),
  phone: z.string(),
  places: z.array(z.string()),
  /** What Healthcare brought into the balance, after commission. Below zero: the clinic took the money itself and owes the commission. */
  earnedPaise: paise,
  /** Asked for and not paid yet. It has left the balance already. */
  requestedPaise: paise,
  paidPaise: paise,
  /** One balance for every service of this partner. */
  balancePaise: paise,
})
export type SettlementDto = z.infer<typeof settlementSchema>

export const healthWithdrawalStates = ['requested', 'approved', 'paid', 'rejected', 'cancelled'] as const
export type HealthWithdrawalState = (typeof healthWithdrawalStates)[number]
export const askWithdrawalSchema = z.object({
  amountPaise: paise.min(100, 'Enter an amount.').max(100_000_000, 'This amount is too high.'),
  payTo: payToSchema,
})
export type AskWithdrawal = z.infer<typeof askWithdrawalSchema>
export const healthWithdrawalSchema = z.object({
  id: z.uuid(),
  amountPaise: paise,
  status: z.enum(healthWithdrawalStates),
  reason: z.string(),
  reference: z.string(),
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
})
export type HealthWithdrawalDto = z.infer<typeof healthWithdrawalSchema>
export const ownerMoneySchema = z.object({
  balancePaise: paise,
  minPaise: paise,
  requests: z.array(healthWithdrawalSchema),
})
export type OwnerMoneyDto = z.infer<typeof ownerMoneySchema>
export const adminHealthWithdrawalSchema = healthWithdrawalSchema.extend({
  owner: z.object({ name: z.string(), phone: z.string() }),
  places: z.array(z.string()),
  payTo: payToSchema,
})
export type AdminHealthWithdrawalDto = z.infer<typeof adminHealthWithdrawalSchema>
export const listHealthWithdrawalsSchema = z.object({ status: z.enum(healthWithdrawalStates).optional() })
/** Nothing is sent from here: "paid" records that our team has sent the money. */
export const answerWithdrawalSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('approved') }),
  z.object({ to: z.literal('rejected'), reason: z.string().trim().min(3, 'Enter a reason.').max(300) }),
  z.object({ to: z.literal('paid'), reference: z.string().trim().min(3, 'Enter the reference of the payment.').max(80) }),
])
export type AnswerWithdrawal = z.infer<typeof answerWithdrawalSchema>

/* ---------- Reviews ---------- */

export const adminHealthReviewSchema = z.object({
  id: z.uuid(),
  place: z.string(),
  /** The doctor or service. */
  title: z.string(),
  customer: z.string(),
  rating: z.number().int(),
  comment: z.string(),
  createdAt: z.iso.datetime(),
})
export type AdminHealthReviewDto = z.infer<typeof adminHealthReviewSchema>
