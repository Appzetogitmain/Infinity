import { z } from 'zod'
import { payoutDirections, payoutParties, payoutSchema } from './index'

/**
 * The admin's payment, finance and report pages. Every sum is worked out on the server over all orders that
 * match, never over one page of them. Money is whole paise. Days are Indian days, both ends included.
 */

const money = z.number().int()
const count = z.number().int()
const day = z.iso.date()
const text = (max: number) => z.string().trim().max(max)

/** Leave both days out for all time. */
const period = { from: day.optional(), to: day.optional() }
const inOrder = (q: { from?: string; to?: string }) => !q.from || !q.to || q.from <= q.to
const orderProblem = { path: ['to'], message: 'The last day is before the first.' }

/** The most rows one answer holds. Only an export asks for this many. */
export const EXPORT_ROWS = 5000
const pageFields = {
  search: text(80).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(EXPORT_ROWS).default(25),
}

/* ---------- Orders with their money ---------- */

/** Statuses as the report shows them, each with the order statuses it stands for. */
export const reportStates = {
  pending: ['created'],
  accepted: ['confirmed'],
  processing: ['preparing', 'ready_for_pickup', 'reached_pickup'],
  on_the_way: ['picked_up', 'reached_drop'],
  delivered: ['delivered'],
  cancelled: ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'],
} as const
export type ReportState = keyof typeof reportStates
export const reportStateNames = Object.keys(reportStates) as [ReportState, ...ReportState[]]

export const orderReportQuerySchema = z
  .object({
    ...period,
    /** Which day of an order counts: the day it was placed or the day it was delivered. */
    by: z.enum(['placed', 'delivered']).default('placed'),
    /** Orders of restaurants that stand inside this zone. */
    zoneId: z.uuid().optional(),
    restaurantId: z.uuid().optional(),
    state: z.enum(reportStateNames).optional(),
    /** "due", "paid", "not_needed", and "refunded" or "failed" once an order can have them. */
    paymentStatus: z.string().regex(/^[a-z_]{2,30}$/).optional(),
    /** "offline" is cash on delivery, "online" is everything else. */
    channel: z.enum(['offline', 'online']).optional(),
    ...pageFields,
  })
  .refine(inOrder, orderProblem)
export type OrderReportQuery = z.infer<typeof orderReportQuerySchema>

const orderMoney = {
  itemsPaise: money,
  packagingPaise: money,
  discountPaise: money,
  /** GST on food and packaging, and on the platform fee. */
  taxPaise: money,
  deliveryPaise: money,
  platformFeePaise: money,
  tipPaise: money,
  totalPaise: money,
}
export const orderReportRowSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  createdAt: z.iso.datetime(),
  deliveredAt: z.iso.datetime().nullable(),
  status: z.string(),
  customerName: z.string(),
  customerPhone: z.string(),
  restaurantId: z.uuid(),
  restaurantName: z.string(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
  ...orderMoney,
})
export type OrderReportRow = z.infer<typeof orderReportRowSchema>

export const orderReportSchema = z.object({
  rows: z.array(orderReportRowSchema),
  /** How many orders match, on all pages. */
  total: count,
  totals: z.object(orderMoney),
  /** Who got what, from the matching orders that were delivered. */
  earned: z.object({ orders: count, platformPaise: money, commissionPaise: money, restaurantPaise: money, riderPaise: money }),
  /** Order status to number of orders, with every filter but the status and the payment status. */
  byStatus: z.record(z.string(), count),
  /** Payment status to number of orders, with the same filters. */
  byPayment: z.record(z.string(), count),
})
export type OrderReport = z.infer<typeof orderReportSchema>

/* ---------- Restaurants: sales, commission and tax. By the day of delivery. ---------- */

export const shopReportQuerySchema = z
  .object({ ...period, zoneId: z.uuid().optional(), isActive: z.stringbool().optional(), search: text(80).default('') })
  .refine(inOrder, orderProblem)
export type ShopReportQuery = z.infer<typeof shopReportQuerySchema>

const shopMoney = {
  orders: count,
  /** Dishes sold. */
  dishes: count,
  itemsPaise: money,
  packagingPaise: money,
  discountPaise: money,
  /** GST on food and packaging. */
  gstPaise: money,
  platformFeePaise: money,
  platformFeeGstPaise: money,
  totalPaise: money,
  commissionPaise: money,
  restaurantPaise: money,
  platformPaise: money,
}
export const shopReportSchema = z.object({
  /** Every approved restaurant, and any other one with a delivered order. The one that sold most comes first. */
  rows: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      logo: z.string(),
      isActive: z.boolean(),
      /** The rate for new orders. Each order keeps the rate it was placed with. */
      commissionBps: count,
      /** 0: not rated yet. */
      rating: z.number(),
      ratingCount: count,
      ...shopMoney,
    })
  ),
  totals: z.object(shopMoney),
})
export type ShopReport = z.infer<typeof shopReportSchema>

/* ---------- What the platform paid for its customers. By the day of delivery. ---------- */

export const expenseTypes = ['coupon_discount', 'free_delivery'] as const
export type ExpenseType = (typeof expenseTypes)[number]
export const expenseReportQuerySchema = z
  .object({ ...period, type: z.enum(expenseTypes).optional(), ...pageFields })
  .refine(inOrder, orderProblem)
export type ExpenseReportQuery = z.infer<typeof expenseReportQuerySchema>

export const expenseReportSchema = z.object({
  rows: z.array(
    z.object({
      orderId: z.uuid(),
      number: z.string(),
      at: z.iso.datetime(),
      type: z.enum(expenseTypes),
      /** The coupon code. Empty for free delivery. */
      note: z.string(),
      customerName: z.string(),
      amountPaise: money,
    })
  ),
  total: count,
  totalPaise: money,
  /** Counted with every filter but the type. */
  byType: z.record(z.enum(expenseTypes), money),
})
export type ExpenseReport = z.infer<typeof expenseReportSchema>

/* ---------- Overviews ---------- */

export const overviewQuerySchema = z.object(period).refine(inOrder, orderProblem)
export type OverviewQuery = z.infer<typeof overviewQuerySchema>

export const overviewSchema = z.object({
  /** Orders placed in the period. */
  byStatus: z.record(z.string(), count),
  byPayment: z.record(z.string(), count),
  offlineOrders: count,
  /** Delivered in the period. */
  delivered: z.object({
    orders: count,
    totalPaise: money,
    commissionPaise: money,
    platformFeePaise: money,
    deliveryPaise: money,
    tipPaise: money,
    /** GST on food, packaging and the platform fee. */
    taxPaise: money,
    discountPaise: money,
    waivedDeliveryPaise: money,
    restaurantPaise: money,
    /** The partners' pay, with tips. */
    riderPaise: money,
    platformPaise: money,
    /** From order to delivery, all orders together. */
    minutes: z.number(),
    overAnHour: count,
    /** Partners who delivered at least one of them. */
    riders: count,
  }),
  customers: z.object({
    total: count,
    active: count,
    blocked: count,
    /** Joined in the period. */
    joined: count,
    /** Placed an order in the period, and more than one. */
    ordered: count,
    repeat: count,
  }),
  /** As things are now, whatever the period. */
  now: z.object({
    restaurants: count,
    restaurantRequests: count,
    riders: count,
    riderRequests: count,
    items: count,
    itemRequests: count,
    addons: count,
    /** The totals of open cash orders. */
    toCollectPaise: money,
  }),
  /** This year up to this month, by the day of delivery. */
  months: z.array(z.object({ month: z.string(), orders: count, totalPaise: money })),
})
export type Overview = z.infer<typeof overviewSchema>

/** Who holds or is owed what, counted from the very first order. */
export const financeSummarySchema = z.object({
  /** What customers paid for delivered orders. */
  collectedPaise: money,
  taxPaise: money,
  commissionPaise: money,
  platformPaise: money,
  restaurants: z.object({ earnedPaise: money, paidPaise: money, duePaise: money, overpaidPaise: money }),
  riders: z.object({ earnedPaise: money, handedInPaise: money, paidPaise: money, holdingPaise: money, duePaise: money }),
  /** Payout requests that wait for an admin. */
  requests: z.object({ count, amountPaise: money }),
  /**
   * What delivered orders brought in, less the shares of restaurants, partners and the platform. Always 0
   * when every order was shared out in full.
   */
  differencePaise: money,
})
export type FinanceSummary = z.infer<typeof financeSummarySchema>

/* ---------- Payments to and from restaurants and partners ---------- */

export const payoutEntriesQuerySchema = z
  .object({ ...period, party: z.enum(payoutParties), direction: z.enum(payoutDirections).optional(), ...pageFields })
  .refine(inOrder, orderProblem)
export type PayoutEntriesQuery = z.infer<typeof payoutEntriesQuerySchema>

export const payoutEntriesSchema = z.object({
  rows: z.array(payoutSchema.extend({ partyName: z.string(), partyPhone: z.string() })),
  total: count,
  totalPaise: money,
})
export type PayoutEntries = z.infer<typeof payoutEntriesSchema>

/** The smallest payout a restaurant can ask for. 0: any amount. */
export const minimumWithdrawalSchema = z.object({
  minimumPaise: z.number().int().min(0, 'Enter zero or more.').max(100_000_000, 'This amount is too high.').default(0),
})
export type MinimumWithdrawal = z.infer<typeof minimumWithdrawalSchema>

/* ---------- The payment gateway ---------- */

/** Which keys are saved. Never the keys themselves: they belong to the developer panel. */
export const gatewayStatusSchema = z.object({
  /** False when the server has no ENCRYPTION_KEY, so no key can be saved or read. */
  canRead: z.boolean(),
  mode: z.enum(['test', 'live']),
  hasKeyId: z.boolean(),
  hasKeySecret: z.boolean(),
  hasWebhookSecret: z.boolean(),
  /** Food orders that were not cash on delivery, so far. */
  onlineOrders: count,
})
export type GatewayStatus = z.infer<typeof gatewayStatusSchema>
