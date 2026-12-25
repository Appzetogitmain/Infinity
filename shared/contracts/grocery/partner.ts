import { z } from 'zod'
import { changeGroceryStatusSchema, listOrdersSchema, productInputSchema, storeInputSchema } from './index'
import { dayRangeSchema } from './reports'

/** Contracts for the seller's side of Grocery (M03): the store owner in the Vendor app. Money is whole paise. */

/* ---------- Stores ---------- */

/** What a seller may say about their own store. The commission and the delivery radius stay with the admin. */
export const registerStoreSchema = storeInputSchema
  .pick({
    name: true,
    storeType: true,
    ownerName: true,
    phone: true,
    addressLine: true,
    area: true,
    city: true,
    state: true,
    pincode: true,
    location: true,
    image: true,
    openTime: true,
    closeTime: true,
    deliveryMinutes: true,
    minOrderPaise: true,
  })
  .refine((s) => (s.openTime === '') === (s.closeTime === ''), {
    path: ['closeTime'],
    message: 'Enter both the opening and the closing time, or leave both empty.',
  })
export type RegisterStore = z.infer<typeof registerStoreSchema>

export const acceptingSchema = z.object({ isAcceptingOrders: z.boolean() })

/** A store as its owner sees it. */
export const ownedStoreSchema = z.object({
  ...registerStoreSchema.shape,
  id: z.uuid(),
  /** Off until an admin switches the store on. Customers see only active stores. */
  isActive: z.boolean(),
  isAcceptingOrders: z.boolean(),
  /** Taking orders at this moment: active, accepting and inside its hours. */
  isOpen: z.boolean(),
  closedReason: z.string(),
  commissionBps: z.number().int(),
  rating: z.number(),
  ratingCount: z.number().int(),
  productCount: z.number().int(),
  createdAt: z.iso.datetime(),
})
export type OwnedStoreDto = z.infer<typeof ownedStoreSchema>

/* ---------- Catalogue ---------- */

/** A product of the seller's own store, so the store is never sent. */
export const storeProductInputSchema = productInputSchema
  .omit({ storeId: true })
  .refine((p) => new Set(p.packs.map((pack) => pack.label.toLowerCase())).size === p.packs.length, {
    path: ['packs'],
    message: 'Two pack sizes have the same name.',
  })
export type StoreProductInput = z.infer<typeof storeProductInputSchema>

export const availabilitySchema = z.object({ isAvailable: z.boolean() })
/** Null is "not counted". */
export const packStockSchema = z.object({ stock: z.number().int().min(0).max(100_000).nullable() })
export const removedProductSchema = z.object({
  /** False: it was ordered before, so it stays for those orders and is only switched off. */
  deleted: z.boolean(),
})

/* ---------- Orders ---------- */

/** What the store itself may move an order to. Once a delivery partner has it, not "picked_up" or "delivered". */
export const storeChoices = ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'delivered', 'cancelled_by_restaurant'] as const
export type StoreChoice = (typeof storeChoices)[number]

export const storeStatusSchema = changeGroceryStatusSchema
  .extend({ to: z.enum(storeChoices) })
  .refine((s) => s.to !== 'cancelled_by_restaurant' || (s.reason ?? '').length >= 3, {
    path: ['reason'],
    message: 'Tell the customer why.',
  })
export type StoreStatus = z.infer<typeof storeStatusSchema>

/** The admin's filters, and "past" for the finished orders. */
export const storeOrdersSchema = listOrdersSchema.extend({ group: z.enum(['live', 'past']).optional() })

/* ---------- Home ---------- */

/** A pack with this many or fewer left is low on stock. */
export const LOW_STOCK = 5

export const storeSummarySchema = z.object({
  /** Placed today by the clock in India, without the cancelled ones. */
  ordersToday: z.number().int(),
  deliveredToday: z.number().int(),
  /** The products of today's delivered orders, without fees and delivery. */
  salesTodayPaise: z.number().int(),
  /** New orders nobody answered yet. */
  waiting: z.number().int(),
  /** Accepted and not finished. */
  inProgress: z.number().int(),
  products: z.number().int(),
  /** Products with a pack that has none left. */
  outOfStock: z.number().int(),
  /** Products with a pack that has 1 to LOW_STOCK left. */
  lowStock: z.number().int(),
})
export type StoreSummary = z.infer<typeof storeSummarySchema>

/* ---------- Insights ---------- */

/** The longest period one answer covers, both days counted in. */
export const INSIGHT_DAYS = 90
/** The most orders one answer counts. `isPartial` says that older ones were left out. */
export const INSIGHT_ORDERS = 20_000

const DAY = 24 * 60 * 60_000
const daysIn = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY + 1

/** Two days in India such as 2026-12-24, both needed and both counted in. */
export const storeInsightsQuerySchema = dayRangeSchema
  .refine(({ from, to }) => Boolean(from && to), { path: ['from'], message: 'Send the first and the last day.' })
  .refine(({ from, to }) => !from || !to || !(daysIn(from, to) > INSIGHT_DAYS), {
    path: ['to'],
    message: `Choose at most ${INSIGHT_DAYS} days.`,
  })
  .transform(({ from = '', to = '' }) => ({ from, to }))
export type StoreInsightsQuery = z.infer<typeof storeInsightsQuerySchema>

const count = z.number().int()
/** What the orders placed on some days add up to. Money is counted from the delivered ones only. */
const insightSums = {
  /** Placed, without the cancelled ones. */
  orders: count,
  delivered: count,
  cancelled: count,
  /** The products of delivered orders, without tax, fees and delivery. */
  salesPaise: count,
  /** The platform's part of the sales, at the rate the store had when each order was placed. */
  commissionPaise: count,
  /** The store's part of the sales: sales less commission. */
  sharePaise: count,
  /** What the store itself took at the door: delivered cash orders no delivery partner took, with tax, fees and delivery. */
  cashPaise: count,
}
export const insightDaySchema = z.object({ day: z.string(), ...insightSums })
export type InsightDay = z.infer<typeof insightDaySchema>

export const storeInsightsSchema = z.object({
  from: z.string(),
  to: z.string(),
  ...insightSums,
  /** Sales for each delivered order. 0 without one. */
  averageOrderPaise: count,
  /** Every day of the period, the oldest first, also the days without orders. */
  days: z.array(insightDaySchema),
  /** The products that sold the most packs in delivered orders, at most 10. */
  topProducts: z.array(z.object({ productId: z.uuid(), name: z.string(), quantity: count, salesPaise: count })),
  /** Products on sale now that were in no delivered order of the period, at most 50 by name. */
  unsold: z.array(z.object({ id: z.uuid(), name: z.string() })),
  unsoldCount: count,
  /** There were more than INSIGHT_ORDERS orders, so only the newest were counted. */
  isPartial: z.boolean(),
})
export type StoreInsights = z.infer<typeof storeInsightsSchema>
