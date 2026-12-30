import { z } from 'zod'
import { payToSchema } from '../payments'
import { saleKinds, saleSchema } from './shop'

/** The money, reviews and deliveries of Beauty in the admin panel, and the payout requests of salon owners. */
const paise = z.number().int()

/* ---------- Reports ---------- */

export const reportRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'The end is before the start.' })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= 366 * 86_400_000, { path: ['to'], message: 'Choose at most one year.' })
export type ReportRange = z.infer<typeof reportRangeSchema>

const figures = {
  visits: z.number().int(),
  orders: z.number().int(),
  /** Finished visits (also those of packages), products and courses, before coupons, without travel and delivery charges. */
  salesPaise: paise,
  commissionPaise: paise,
  couponPaise: paise,
}
export const beautyReportSchema = z.object({
  totals: z.object({
    ...figures,
    visitsPaise: paise,
    productsPaise: paise,
    coursesPaise: paise,
    /** Packages paid in this time. They count as sales when their visits are used. */
    packagesSoldPaise: paise,
    refundPaise: paise,
    /** Paid by customers for delivery, and paid to captains for it. */
    deliveryPaise: paise,
    riderPayPaise: paise,
    cancelled: z.number().int(),
    noShows: z.number().int(),
    customers: z.number().int(),
  }),
  /** Only days with sales. */
  days: z.array(z.object({ day: z.iso.date(), ...figures })),
  salons: z.array(z.object({ id: z.uuid(), name: z.string(), city: z.string(), ...figures })),
  services: z.array(z.object({ name: z.string(), category: z.string(), count: z.number().int(), salesPaise: paise })),
})
export type BeautyReport = z.infer<typeof beautyReportSchema>

/* ---------- Payments ---------- */

export const paymentViews = ['all', 'online', 'salon', 'refunded'] as const
export const listPaymentsSchema = z.object({ view: z.enum(paymentViews).default('all') })
export const beautyPaymentSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  kind: z.enum(['visit', ...saleKinds]),
  salon: z.string(),
  customer: z.string(),
  phone: z.string(),
  status: z.string(),
  totalPaise: paise,
  couponPaise: paise,
  /** Through the app or the wallet. */
  onlinePaise: paise,
  /** Taken at the salon or at the door, and how. */
  collectedPaise: paise,
  collectedBy: z.string(),
  refundPaise: paise,
  commissionPaise: paise,
  createdAt: z.iso.datetime(),
})
export type BeautyPaymentDto = z.infer<typeof beautyPaymentSchema>

/* ---------- Settlements and payout requests ---------- */

export const settlementSchema = z.object({
  ownerId: z.uuid(),
  name: z.string(),
  phone: z.string(),
  salons: z.array(z.string()),
  /** What Beauty brought into the balance, after commission. Below zero: the salon took the money itself and owes the commission. */
  earnedPaise: paise,
  /** Asked for and not paid yet. It has left the balance already. */
  requestedPaise: paise,
  paidPaise: paise,
  /** One balance for every service of this partner. */
  balancePaise: paise,
})
export type SettlementDto = z.infer<typeof settlementSchema>

export const beautyWithdrawalStates = ['requested', 'approved', 'paid', 'rejected', 'cancelled'] as const
export type BeautyWithdrawalState = (typeof beautyWithdrawalStates)[number]
export const askWithdrawalSchema = z.object({
  amountPaise: paise.min(100, 'Enter an amount.').max(100_000_000, 'This amount is too high.'),
  payTo: payToSchema,
})
export type AskWithdrawal = z.infer<typeof askWithdrawalSchema>
export const beautyWithdrawalSchema = z.object({
  id: z.uuid(),
  amountPaise: paise,
  status: z.enum(beautyWithdrawalStates),
  reason: z.string(),
  reference: z.string(),
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
})
export type BeautyWithdrawalDto = z.infer<typeof beautyWithdrawalSchema>
export const ownerMoneySchema = z.object({
  balancePaise: paise,
  minPaise: paise,
  requests: z.array(beautyWithdrawalSchema),
})
export type OwnerMoneyDto = z.infer<typeof ownerMoneySchema>
export const adminBeautyWithdrawalSchema = beautyWithdrawalSchema.extend({
  owner: z.object({ name: z.string(), phone: z.string() }),
  salons: z.array(z.string()),
  payTo: payToSchema,
})
export type AdminBeautyWithdrawalDto = z.infer<typeof adminBeautyWithdrawalSchema>
export const listBeautyWithdrawalsSchema = z.object({ status: z.enum(beautyWithdrawalStates).optional() })
/** Nothing is sent from here: "paid" records that our team has sent the money. */
export const answerWithdrawalSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('approved') }),
  z.object({ to: z.literal('rejected'), reason: z.string().trim().min(3, 'Enter a reason.').max(300) }),
  z.object({ to: z.literal('paid'), reference: z.string().trim().min(3, 'Enter the reference of the payment.').max(80) }),
])
export type AnswerWithdrawal = z.infer<typeof answerWithdrawalSchema>

/* ---------- Reviews and deliveries ---------- */

export const adminBeautyReviewSchema = z.object({
  id: z.uuid(),
  salon: z.string(),
  customer: z.string(),
  visitNumber: z.string(),
  rating: z.number().int(),
  comment: z.string(),
  createdAt: z.iso.datetime(),
})
export type AdminBeautyReviewDto = z.infer<typeof adminBeautyReviewSchema>

/** Products that are brought to customers. */
export const adminDeliverySchema = saleSchema.extend({
  riderPayPaise: paise,
  /** Cash that the captain takes, or took, at the door. */
  cashPaise: paise,
})
export type AdminDeliveryDto = z.infer<typeof adminDeliverySchema>
