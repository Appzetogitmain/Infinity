import { z } from 'zod'
import { changeGroceryStatusSchema, listOrdersSchema, productInputSchema, storeInputSchema } from './index'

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

/** What the store itself may move an order to. It delivers the order too: Grocery has no driver yet. */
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
