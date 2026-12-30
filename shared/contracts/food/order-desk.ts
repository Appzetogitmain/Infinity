import { z } from 'zod'
import { driverApplicationSchema, locationSchema } from '../accounts'
import { foodOrderSchema, foodStates } from './index'

/** Contracts for the admin's order pages: the dashboard, the order lists and bulk orders. Money is whole paise. */
const money = z.number().int()
const count = z.number().int()
const day = z.iso.date()

/* ---------- Bulk orders ---------- */

export const vehicleTypes = driverApplicationSchema.shape.vehicleType.options
const vehicle = z.enum(vehicleTypes)

/** When an order counts as bulk and how it is handled. Copied onto the order when it is placed. */
export const bulkRulesSchema = z
  .object({
    isEnabled: z.boolean().default(false),
    /** Food in the cart at or above this. null: the amount does not count. */
    minAmountPaise: z.number().int().min(100, 'Enter an amount above zero.').max(1_000_000_000).nullable().default(null),
    /** One dish in one size at or above this. null: the quantity does not count. */
    minQuantity: z.number().int().min(2, 'Enter 2 or more.').max(999).nullable().default(null),
    /** The restaurant gets its own time to answer a bulk order. */
    requiresApproval: z.boolean().default(true),
    approvalMinutes: z.number().int().min(1).max(1440).default(10),
    /** Only drivers with one of these may take it. Empty: any driver. */
    vehicleTypes: z.array(vehicle).max(vehicleTypes.length).default([]),
  })
  .strict()
  .refine((rules) => !rules.isEnabled || rules.minAmountPaise !== null || rules.minQuantity !== null, {
    path: ['minAmountPaise'],
    message: 'Set an amount or a quantity, or no order will ever count as bulk.',
  })
export type BulkRules = z.infer<typeof bulkRulesSchema>

export const bulkOverviewSchema = z.object({
  rules: bulkRulesSchema,
  /** null: never saved, so bulk orders are off. */
  updatedAt: z.iso.datetime().nullable(),
  updatedByName: z.string(),
  /** The last 7 days, except `waiting` and `noRider`, which are now. */
  activity: z.object({
    total: count,
    waiting: count,
    approved: count,
    rejected: count,
    timedOut: count,
    noRider: count,
  }),
})
export type BulkOverview = z.infer<typeof bulkOverviewSchema>

/* ---------- The order lists ---------- */

export const orderGroups = ['all', 'live', 'pending', 'delivered', 'cancelled', 'assigned', 'bulk', 'bulk_waiting', 'bulk_no_rider'] as const
export type OrderGroup = (typeof orderGroups)[number]
export const paymentStatuses = ['due', 'paid', 'not_needed', 'refunded'] as const

export const orderDeskQuerySchema = z
  .object({
    group: z.enum(orderGroups).default('all'),
    status: z.enum(foodStates).optional(),
    /** Part of the order number, the customer's name or phone, or the restaurant's name. */
    search: z.string().trim().max(80).default(''),
    paymentStatus: z.enum(paymentStatuses).optional(),
    minPaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    maxPaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    /** Days in India, both included. */
    from: day.optional(),
    to: day.optional(),
    restaurantId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(20),
  })
  .refine((q) => q.minPaise === undefined || q.maxPaise === undefined || q.minPaise <= q.maxPaise, {
    path: ['maxPaise'],
    message: 'The highest amount must be at least the lowest.',
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: 'The last day must be on or after the first.' })
export type OrderDeskQuery = z.infer<typeof orderDeskQuerySchema>

export const deskOrderSchema = foodOrderSchema.extend({
  /** null: an ordinary order. */
  bulk: z
    .object({
      reason: z.enum(['amount', 'quantity']),
      /** null: the usual wait. */
      approvalMinutes: count.nullable(),
      vehicleTypes: z.array(z.string()),
      /** What it waits for now. */
      waitsFor: z.enum(['restaurant', 'driver']).nullable(),
    })
    .nullable(),
})
export type DeskOrder = z.infer<typeof deskOrderSchema>
export const orderDeskSchema = z.object({ total: count, orders: z.array(deskOrderSchema) })

/* ---------- Dashboard and overview ---------- */

export const dashboardPeriods = ['overall', 'today', 'week', 'month', 'year'] as const
export type DashboardPeriod = (typeof dashboardPeriods)[number]
export const dashboardQuerySchema = z.object({
  period: z.enum(dashboardPeriods).default('overall'),
  /** Only orders of restaurants that stand in this zone. */
  zoneId: z.uuid().optional(),
})
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>

export const foodDashboardSchema = z.object({
  /** Orders placed in the period. A status with none is left out. */
  byStatus: z.partialRecord(z.enum(foodStates), count),
  /** Of the delivered ones among them. */
  money: z.object({
    revenuePaise: money,
    commissionPaise: money,
    deliveryPaise: money,
    platformFeePaise: money,
    gstPaise: money,
    riderPayPaise: money,
    platformPaise: money,
  }),
  /** Now, for all of Food, whatever the period and zone. */
  totals: z.object({
    restaurants: count,
    restaurantRequests: count,
    drivers: count,
    driverRequests: count,
    items: count,
    addons: count,
    customers: count,
  }),
  /** This year in India, January first. All twelve months are there. */
  months: z.array(z.object({ month: z.number().int(), orders: count, revenuePaise: money, commissionPaise: money })),
  recent: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      status: z.enum(foodStates),
      customerName: z.string(),
      totalPaise: money,
      createdAt: z.iso.datetime(),
    })
  ),
})
export type FoodDashboard = z.infer<typeof foodDashboardSchema>

/** The best of the dashboard: the same query. */
export const foodTopsSchema = z.object({
  /** The dishes sold most in the delivered orders of the period, the best first, at most five. The sales are with add-ons. */
  dishes: z.array(z.object({ id: z.uuid(), name: z.string(), image: z.string(), quantity: count, salesPaise: money })),
  /**
   * The delivered orders of the period by the zone they were sent to, the one that sold most first, each with its five best
   * areas. Every active zone is there, whatever zone the dashboard shows. `id` is "" for orders sent outside every zone.
   */
  zones: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      orders: count,
      salesPaise: money,
      areas: z.array(z.object({ name: z.string(), orders: count, salesPaise: money })),
    })
  ),
  /** How each restaurant with an order in the period and zone answered its orders. */
  kitchens: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      orders: count,
      accepted: count,
      /** The average of the accepted ones, from the order to the yes. 0 when none was accepted. */
      acceptMinutes: z.number(),
      /** Turned down by the restaurant, or cancelled because it did not answer in time. */
      missed: count,
    })
  ),
})
export type FoodTops = z.infer<typeof foodTopsSchema>

/** Profit and loss: every day of a month, or every month of a year. */
export const profitQuerySchema = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
    year: z.string().regex(/^\d{4}$/).optional(),
    zoneId: z.uuid().optional(),
  })
  .refine((q) => Boolean(q.month) !== Boolean(q.year), { path: ['month'], message: 'Give a month or a year.' })
export type ProfitQuery = z.infer<typeof profitQuerySchema>

/** Of the delivered orders, by the day they were placed in India. */
export const foodProfitSchema = z.object({
  rows: z.array(
    z.object({
      /** "2026-12-24" for a day, "2026-12" for a month. */
      key: z.string(),
      orders: count,
      /** What customers paid. */
      salesPaise: money,
      restaurantPaise: money,
      riderPaise: money,
      /** The GST on the platform fee, which the platform owes. */
      gstPaise: money,
      /** salesPaise less the three above. Below zero is a loss. */
      profitPaise: money,
    })
  ),
})
export type FoodProfit = z.infer<typeof foodProfitSchema>

/** How things move over time. The zone is the dashboard's; the windows are fixed. */
export const trendsQuerySchema = z.object({ zoneId: z.uuid().optional() })
export type TrendsQuery = z.infer<typeof trendsQuerySchema>

export const foodTrendsSchema = z.object({
  /** The last 30 days in India, today last, by the day the delivered orders were placed. */
  days: z.array(
    z.object({
      day,
      orders: count,
      salesPaise: money,
      /** The ones a delivery partner brought, which have a delivery time. */
      timed: count,
      /** Their average, from the order to the door. 0 when there is none. */
      minutes: count,
      /** Of them, the ones that took longer than the time the customer was first shown. */
      late: count,
    })
  ),
  /** The last 12 months in India, this month last, of the delivered orders. */
  months: z.array(
    z.object({
      /** "2026-12" */
      month: z.string(),
      orders: count,
      salesPaise: money,
      /** Customers whose first delivered order was in this month, and ones who had ordered in an earlier month. */
      newCustomers: count,
      repeatCustomers: count,
    })
  ),
})
export type FoodTrends = z.infer<typeof foodTrendsSchema>

/* ---------- Live operations ---------- */

/** An approved delivery partner, online or not. */
export const deskDriverSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  vehicleType: z.string(),
  vehicleNumber: z.string(),
  isOnline: z.boolean(),
  /** The last place their phone reported, and when. */
  location: locationSchema.nullable(),
  locatedAt: z.iso.datetime().nullable(),
  /** Food orders they carry now. */
  orders: z.array(z.string()),
})
export type DeskDriver = z.infer<typeof deskDriverSchema>
