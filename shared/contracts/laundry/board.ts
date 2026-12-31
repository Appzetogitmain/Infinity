import { z } from 'zod'
import { daySchema, serviceIds, text } from './index'
import { laundryStates } from './states'

/**
 * Contracts of the numbers in the Laundry admin: the dashboard, the overviews and the reports. An order counts on the day it
 * was placed, in India. Money is of delivered orders only, and is split as the payouts split it.
 */

const count = z.number().int()
const days = { from: daySchema.optional(), to: daySchema.optional(), city: text(80).default('') }
const isInOrder = ({ from, to }: { from?: string | undefined; to?: string | undefined }) => !from || !to || from <= to
const wrongDays = { path: ['to'], message: 'The last day is before the first.' }

/** Without days: since the beginning. */
export const boardQuerySchema = z.object(days).refine(isInOrder, wrongDays)
export type BoardQuery = z.infer<typeof boardQuerySchema>

/** How an order was paid. "given_back" is only a question: every order of which money went back, all of it or a part. */
export const paymentStates = ['paid', 'due', 'refunded', 'not_needed'] as const
export type PaymentState = (typeof paymentStates)[number]

const moneySchema = z.object({
  orders: count, grams: count,
  /** What customers pay: services, less discounts, with the fees. */
  revenuePaise: count, servicePaise: count, discountPaise: count, journeysPaise: count, platformFeePaise: count,
  /** Who gets it. The three add up to the revenue. */
  shopPaise: count, ridersPaise: count, platformPaise: count,
  commissionPaise: count,
  /** Plans that customers paid online in these days, and the commission on them. */
  plansPaise: count, planCommissionPaise: count,
  /** Given back after complaints: all of it, and the part that Infinity pays. */
  claimsPaise: count, ourClaimsPaise: count,
  /** What is left for Infinity: its part and the commission of plans, less the complaints it pays. */
  profitPaise: count,
})
export type BoardMoney = z.infer<typeof moneySchema>

export const adminBoardSchema = z.object({
  byStatus: z.partialRecord(z.enum(laundryStates), count), byPayment: z.partialRecord(z.enum(paymentStates), count), cashOrders: count, refundedPaise: count, money: moneySchema,
  /** The state of now, whatever the days. */
  now: z.object({
    shops: count, waitingShops: count, waitingServices: count, captains: count, subscribers: count, openClaims: count, late: count, withoutRider: count, toCollectPaise: count, duePaise: count,
  }),
  customers: z.object({ ordered: count, repeat: count }),
  /** The newest orders, whatever the days. */
  recent: z.array(z.object({ id: z.uuid(), number: z.string(), status: z.enum(laundryStates), customerName: z.string(), totalPaise: count, createdAt: z.iso.datetime() })),
  services: z.array(z.object({ service: z.enum(serviceIds), orders: count, paise: count })),
  shops: z.array(z.object({
    id: z.uuid(), name: z.string(), city: z.string(),
    /** All orders, those delivered, and those the shop declined or did not answer. */
    orders: count, delivered: count, missed: count, cancelled: count, late: count, accepted: count, acceptMinutes: count,
    revenuePaise: count, commissionPaise: count, shopPaise: count, claimsPaise: count,
  })),
})
export type AdminBoard = z.infer<typeof adminBoardSchema>

export const trendsQuerySchema = z.object({ city: text(80).default('') })
export const boardTrendsSchema = z.object({
  /** The last 30 days. */
  days: z.array(z.object({ day: daySchema, orders: count, salesPaise: count, late: count, hours: count })),
  /** The last 12 months. A customer is new in the month of their first delivered order. */
  months: z.array(z.object({ month: z.string(), orders: count, salesPaise: count, newCustomers: count, repeatCustomers: count })),
})
export type BoardTrends = z.infer<typeof boardTrendsSchema>

/** The days of a month, or the months of a year. */
export const profitQuerySchema = z.object({ month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/).optional(), year: z.string().regex(/^20\d\d$/).optional(), city: text(80).default('') })
  .refine(({ month, year }) => Boolean(month) !== Boolean(year), { path: ['month'], message: 'Choose a month or a year.' })
export type ProfitQuery = z.infer<typeof profitQuerySchema>
export const boardProfitSchema = z.object({
  rows: z.array(z.object({ key: z.string(), orders: count, revenuePaise: count, shopPaise: count, ridersPaise: count, planCommissionPaise: count, ourClaimsPaise: count, profitPaise: count })),
})
export type BoardProfit = z.infer<typeof boardProfitSchema>

export const paymentsQuerySchema = z.object({
  ...days, payment: z.enum([...paymentStates, 'given_back']).optional(), payBy: z.enum(['online', 'cash']).optional(), only: z.enum(['delivered']).optional(), search: text(60).default(''),
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(5000).default(25),
}).refine(isInOrder, wrongDays)
export type PaymentsQuery = z.infer<typeof paymentsQuerySchema>
const paymentRowSchema = z.object({
  id: z.uuid(), number: z.string(), createdAt: z.iso.datetime(), customer: z.object({ name: z.string(), phone: z.string() }), shopName: z.string(), status: z.enum(laundryStates), payBy: z.enum(['online', 'cash']), payment: z.enum(paymentStates),
  totalPaise: count, paidPaise: count, duePaise: count, backPaise: count, commissionPaise: count, shopPaise: count, ridersPaise: count, platformPaise: count,
})
export type PaymentRow = z.infer<typeof paymentRowSchema>
export const paymentsSchema = z.object({
  total: count, rows: z.array(paymentRowSchema), byPayment: z.partialRecord(z.enum(paymentStates), count),
  /** Of every order that was found, not only of this page. */
  totals: paymentRowSchema.pick({ totalPaise: true, paidPaise: true, duePaise: true, backPaise: true, commissionPaise: true, shopPaise: true, ridersPaise: true, platformPaise: true }),
})
export type Payments = z.infer<typeof paymentsSchema>
