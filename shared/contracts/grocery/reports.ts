import { z } from 'zod'
import { groceryOrderSchema } from './index'

/** Contracts for the Grocery admin's lists and reports. They are read from the orders: nothing here is stored. */
const count = z.number().int()
/** A sum of paise. The round-off can make it negative. */
const sum = z.number().int()

/* ---------- Dates ---------- */

/** Chrome reads 31 February as 3 March, so the date is written back and compared. */
const isRealDay = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day
}
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date such as 2026-12-24.')
  .refine(isRealDay, 'This date does not exist.')

/** Days in India (Asia/Kolkata), both counted in. Leave one out for no limit on that side. */
const days = { from: day.optional(), to: day.optional() }
export type DayRange = { from?: string | undefined; to?: string | undefined }
const inOrder = <T extends z.ZodType<DayRange>>(schema: T) =>
  schema.refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], message: 'The end date is before the start date.' })

export const dayRangeSchema = inOrder(z.object(days))

/* ---------- Order lists ---------- */

/** The most rows a list gives. `hasMore` says that some were left out. */
export const LIST_CAP = 500

export const orderLists = [
  'all',
  'delivered',
  /** A delivery partner is at the store for it. */
  'with_delivery_partner',
  'cancelled',
  'cancelled_by_customer',
  /** Cash that is still to be collected. */
  'payment_due',
  'paid',
  'cash',
  /** Delivered orders whose delivery fee the platform paid. */
  'free_delivery',
] as const
export type OrderList = (typeof orderLists)[number]

export const listGroceryOrdersSchema = inOrder(z.object({ ...days, list: z.enum(orderLists).default('all') }))
/** The newest first. */
export const groceryOrderListSchema = z.object({ orders: z.array(groceryOrderSchema), hasMore: z.boolean() })
export type GroceryOrderList = z.infer<typeof groceryOrderListSchema>

/* ---------- Report ---------- */

/** What delivered orders add up to. items + gst + delivery + platformFee + platformFeeGst + roundOff = total. */
export const salesSumsSchema = z.object({
  orders: count,
  /** Packs sold, all quantities added up. */
  units: count,
  itemsPaise: sum,
  gstPaise: sum,
  deliveryPaise: sum,
  /** Delivery fees the customer did not pay because the order was large enough. */
  waivedDeliveryPaise: sum,
  platformFeePaise: sum,
  platformFeeGstPaise: sum,
  roundOffPaise: sum,
  /** Taken off by coupons. Already out of the total. */
  discountPaise: sum,
  totalPaise: sum,
  commissionPaise: sum,
})
export type SalesSums = z.infer<typeof salesSumsSchema>

export const storeSalesSchema = salesSumsSchema.extend({
  id: z.uuid(),
  name: z.string(),
  /** Of all its reviews, not only those in the period. 0: not rated yet. */
  rating: z.number(),
  ratingCount: count,
})
export type StoreSales = z.infer<typeof storeSalesSchema>

export const taxSources = ['products', 'delivery', 'platform_fee'] as const
export const taxLineSchema = z.object({ source: z.enum(taxSources), incomePaise: sum, taxPaise: sum })
export type TaxLine = z.infer<typeof taxLineSchema>

export const groceryReportSchema = z.object({
  /** How many orders of the period are in each status. */
  byStatus: z.record(z.string(), count),
  /** Stores with a delivered order in the period, the largest sales first. */
  stores: z.array(storeSalesSchema),
  totals: salesSumsSchema,
  tax: z.array(taxLineSchema),
})
export type GroceryReport = z.infer<typeof groceryReportSchema>

/* ---------- Customers ---------- */

export const listGroceryCustomersSchema = z.object({
  /** A part of the name or the phone number. */
  search: z.string().trim().max(60).default(''),
})
export const groceryCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  /** Every grocery order, also the cancelled ones. */
  orders: count,
  /** Only what was delivered. */
  spentPaise: sum,
  firstOrderAt: z.iso.datetime(),
})
export type GroceryCustomer = z.infer<typeof groceryCustomerSchema>
/** The newest customers first. */
export const groceryCustomerListSchema = z.object({ customers: z.array(groceryCustomerSchema), hasMore: z.boolean() })
export type GroceryCustomerList = z.infer<typeof groceryCustomerListSchema>
