import { z } from 'zod'
import { imageSchema } from '../files'
import { applicationStatuses } from '../partners'
import { claimDecisions, claimSchema, daySchema, orderCardSchema, orderSchema, paise, photosSchema, serviceIds, subscriptionStates, taskSchema, text, type ServiceId } from './index'
import { paymentStates } from './board'
import { offeredSchema, ownShopSchema } from './partner'
import { laundryStates } from './states'

/** Contracts of the Laundry pages in the admin panel (M12). 1200 bps is 12%. */

const bps = z.number().int().min(0).max(10_000)

/** The sample rates of the SOP. The business has not approved them: an admin sets the real ones. */
export const sampleCommission: Record<ServiceId, number> = {
  pickup_delivery: 0, dry_cleaning: 1500, steam_ironing: 1000, wash_fold: 1200, shoe_cleaning: 1500, bag_cleaning: 1500, carpet_cleaning: 2000, sofa_cleaning: 2000, curtain_cleaning: 2000, premium_care: 1500,
  wedding_dress: 1500, alterations: 1200, tailoring: 1200, home_organisation: 2000, concierge: 2000, subscription: 1000,
}
export const settingsSchema = z.object({
  platformPaise: paise.default(1000),
  /** What a captain gets for one journey, and for each kilometre after the first three. */
  ridePaise: paise.default(2500), rideKmPaise: paise.default(500), tripFeePaise: paise.default(0),
  commission: z.record(z.enum(serviceIds), bps).default(sampleCommission), renewalBps: bps.default(500),
  /** Minutes a shop has to answer. */
  answerMinutes: z.number().int().min(2).max(1440).default(10),
  /** Hours after which a customer is reminded of a quote, and after which our team looks at it. Silence is never a yes. */
  remindHours: z.number().int().min(1).max(72).default(2), escalateHours: z.number().int().min(1).max(168).default(6),
  /** Hours after the return in which a problem can be reported, and the money of the shop waits. */
  claimHours: z.number().int().min(0).max(720).default(48), claimUpdateHours: z.number().int().min(1).max(168).default(24),
  offerKm: z.number().int().min(1).max(50).default(10), daysAhead: z.number().int().min(1).max(30).default(7),
  banners: z.array(z.object({ image: imageSchema, title: text(60), text: text(120) })).max(8).default([]),
})
export type Settings = z.infer<typeof settingsSchema>
export type SettingsInput = z.input<typeof settingsSchema>

export const adminShopSchema = ownShopSchema.omit({ role: true, services: true }).extend({
  services: z.array(offeredSchema.extend({ commissionBps: z.number().int().nullable() })), signup: z.object({ id: z.uuid(), status: z.enum(applicationStatuses) }).nullable(), requestedAt: z.iso.datetime().nullable(),
  openOrders: z.number().int(),
})
export type AdminShop = z.infer<typeof adminShopSchema>
export const answerShopSchema = z.object({ answer: z.enum(['approve', 'reject', 'suspend', 'restore']), reason: text(300).default('') })
  .refine(({ answer, reason }) => answer === 'approve' || answer === 'restore' || reason.length >= 3, { path: ['reason'], message: 'Tell the owner why.' })
export type AnswerShop = z.infer<typeof answerShopSchema>
export const answerServiceSchema = z.object({ isApproved: z.boolean(), reason: text(300).default(''), commissionBps: bps.nullable().default(null) })
  .refine(({ isApproved, reason }) => isApproved || reason.length >= 3, { path: ['reason'], message: 'Tell the owner why.' })
export type AnswerService = z.infer<typeof answerServiceSchema>

const count = z.number().int()
export const rangeSchema = z.object({ from: daySchema, to: daySchema, city: text(80).default('') }).refine(({ from, to }) => from <= to, { path: ['to'], message: 'The last day is before the first.' })
export type Range = z.infer<typeof rangeSchema>

export const adminListSchema = z.object({
  group: z.enum(['all', 'new', 'coming', 'open', 'awaiting', 'working', 'late', 'visits', 'counter', 'done', 'cancelled']).default('open'), search: text(60).default(''), shopId: z.uuid().optional(), page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50), status: z.enum(laundryStates).optional(), payBy: z.enum(['online', 'cash']).optional(), from: daySchema.optional(), to: daySchema.optional(),
  minPaise: z.coerce.number().int().min(0).optional(), maxPaise: z.coerce.number().int().min(0).optional(),
})
export type AdminList = z.infer<typeof adminListSchema>
export const adminOrderCardSchema = orderCardSchema.extend({
  customer: z.object({ name: z.string(), phone: z.string() }), payBy: z.enum(['online', 'cash']), payment: z.enum(paymentStates),
  /** The rider of the journey that runs now, or of the last one. */
  rider: z.object({ name: z.string(), phone: z.string() }).nullable(),
})
export type AdminOrderCard = z.infer<typeof adminOrderCardSchema>
export const adminOrdersSchema = z.object({ total: count, rows: z.array(adminOrderCardSchema) })
export const adminOrderSchema = orderSchema.extend({
  customer: z.object({ name: z.string(), phone: z.string() }),
  handovers: z.array(z.object({ from: z.string(), to: z.string(), bagCodes: z.array(z.string()), proof: z.string(), note: z.string(), at: z.iso.datetime() })),
  settled: z.object({ customerPaise: count, commissionPaise: count, shopPaise: count, ridersPaise: count, platformPaise: count }),
})
export type AdminOrder = z.infer<typeof adminOrderSchema>

export const adminTaskSchema = taskSchema.omit({ code: true }).extend({ orderId: z.uuid(), number: z.string(), shopName: z.string(), city: z.string(), isUnprocessed: z.boolean(), cashPaise: count, payPaise: count })
export type AdminTask = z.infer<typeof adminTaskSchema>
export const taskHistoryQuerySchema = z.object({ search: text(60).default(''), from: daySchema.optional(), to: daySchema.optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(5000).default(25) })
export const taskHistorySchema = z.object({ total: count, rows: z.array(adminTaskSchema) })
export type TaskHistory = z.infer<typeof taskHistorySchema>
export const assignTaskSchema = z.object({ driverId: z.uuid(), note: text(300).min(3, 'Write why.') })
/** Our team confirms a handover that the apps could not. Both sides must have been asked. */
export const supportHandoverSchema = z.object({ to: z.enum(['customer', 'rider', 'shop']), bagCodes: z.array(z.string()).min(1), note: text(500).min(10, 'Write who confirmed it and how.'), operation: z.uuid() })
export const freeDriverSchema = z.object({ id: z.uuid(), name: z.string(), phone: z.string(), vehicle: z.string(), distanceKm: z.number(), journeys: count })
export type FreeDriver = z.infer<typeof freeDriverSchema>

export const adminClaimSchema = claimSchema.extend({
  customer: z.object({ name: z.string(), phone: z.string() }), shopName: z.string(), paidBy: z.enum(['shop', 'infinity']), snapshot: z.unknown(), isMine: z.boolean(), isLate: z.boolean(), paidPaise: count,
  /** What was decided before, when this is a second look. */
  earlier: z.object({ number: z.string(), decision: z.string(), note: z.string(), refundPaise: count }).nullable(),
})
export type AdminClaim = z.infer<typeof adminClaimSchema>
export const decideClaimSchema = z.object({
  decision: z.enum(claimDecisions), note: text(1000).min(5, 'Explain the decision.'), refundPaise: paise.default(0), paidBy: z.enum(['shop', 'infinity']).default('shop'),
}).refine(({ decision, refundPaise }) => !['refund', 'compensation'].includes(decision) || refundPaise > 0, { path: ['refundPaise'], message: 'Enter an amount.' })
export type DecideClaim = z.infer<typeof decideClaimSchema>

export const shopMoneySchema = z.object({
  shop: z.object({ id: z.uuid(), name: z.string(), ownerName: z.string(), phone: z.string(), city: z.string() }), earnedPaise: count, commissionPaise: count, paidPaise: count, duePaise: count, laterPaise: count,
})
export type ShopMoney = z.infer<typeof shopMoneySchema>
export const recordPayoutSchema = z.object({ amountPaise: paise.min(1, 'Enter an amount.'), reference: text(60).min(3, 'Enter the reference of the bank or UPI.'), note: text(200).default('') })
export type RecordPayout = z.infer<typeof recordPayoutSchema>

export const adminSubscriptionSchema = z.object({
  id: z.uuid(), customer: z.object({ name: z.string(), phone: z.string() }), shopName: z.string(), name: z.string(), status: z.enum(subscriptionStates), totalPaise: count, startDay: daySchema, endDay: daySchema,
})
export type AdminSubscription = z.infer<typeof adminSubscriptionSchema>
export const adminReviewSchema = z.object({ id: z.uuid(), shopName: z.string(), name: z.string(), stars: count, text: z.string(), reply: z.string(), isHidden: z.boolean(), createdAt: z.iso.datetime() })
export type AdminReview = z.infer<typeof adminReviewSchema>
export const hideSchema = z.object({ isHidden: z.boolean() })
export const evidenceSchema = z.object({ photos: photosSchema })
