import { z } from 'zod'
import { phoneSchema } from '../accounts'
import { groceryOrderSchema, groceryStates } from './index'
import { dayRangeSchema, LIST_CAP, orderLists, salesSumsSchema, storeSalesSchema } from './reports'

/** Contracts for the Grocery admin's dashboard, live page, order lists, customers and store details. */
const count = z.number().int()
const paise = z.number().int()
const days = dayRangeSchema.shape
const day = days.from
const search = z.string().trim().max(60).default('')
const inOrder = <T extends z.ZodType<{ from?: string | undefined; to?: string | undefined }>>(schema: T) =>
  schema.refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], message: 'The end date is before the start date.' })

/* ---------- Dashboard ---------- */

export const deskSummarySchema = z.object({
  /** Orders placed in the days chosen, by status. */
  byStatus: z.record(z.string(), count),
  /** Money of the delivered orders placed in the days chosen. */
  totals: salesSumsSchema,
  /** The last 12 months, the oldest first, whatever days were chosen. Money is of delivered orders only. */
  months: z.array(z.object({ month: z.string(), orders: count, revenuePaise: paise, commissionPaise: paise })),
  /** Counted now, not in the days chosen. */
  now: z.object({
    stores: count,
    /** Registered themselves and wait for an answer. */
    storeRequests: count,
    drivers: count,
    driverRequests: count,
    products: count,
    outOfStock: count,
    customers: count,
  }),
  recent: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      status: z.enum(groceryStates),
      customerName: z.string(),
      totalPaise: paise,
      createdAt: z.iso.datetime(),
    })
  ),
})
export type DeskSummary = z.infer<typeof deskSummarySchema>
export type DeskMonth = DeskSummary['months'][number]

/* ---------- Live operations ---------- */

export const liveStoreSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  address: z.string(),
  city: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isAcceptingOrders: z.boolean(),
  /** Why it cannot take an order now, such as its opening hours. Empty when it can. */
  closedReason: z.string(),
  liveOrders: count,
})
export type LiveStore = z.infer<typeof liveStoreSchema>
export const livePartnerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  vehicleType: z.string(),
  vehicleNumber: z.string(),
  isOnline: z.boolean(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  locatedAt: z.iso.datetime().nullable(),
})
export type LivePartner = z.infer<typeof livePartnerSchema>
export const liveSchema = z.object({ stores: z.array(liveStoreSchema), partners: z.array(livePartnerSchema) })
export const acceptingSchema = z.object({ isAcceptingOrders: z.boolean() })

/* ---------- Order lists ---------- */

export const deskLists = [
  ...orderLists,
  'live',
  'created',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'picked_up',
  /** These three stay empty until orders can be paid online. */
  'payment_failed',
  'refund_pending',
  'refunded',
] as const
export type DeskList = (typeof deskLists)[number]
export const paymentStatuses = ['due', 'paid', 'not_needed'] as const

export const findOrdersSchema = inOrder(
  z.object({
    ...days,
    list: z.enum(deskLists).default('all'),
    /** A part of the order number, the customer's name or phone, or the store's name. */
    search,
    storeId: z.uuid().optional(),
    paymentStatus: z.enum(paymentStatuses).optional(),
    minPaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    maxPaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(LIST_CAP).default(20),
  })
)
/** One page, the newest first. `total` counts every order that matches. */
export const orderPageSchema = z.object({ orders: z.array(groceryOrderSchema), total: count })
export type OrderPage = z.infer<typeof orderPageSchema>

/* ---------- Reports ---------- */

export const statusCountsQuerySchema = inOrder(z.object({ ...days, storeId: z.uuid().optional() }))
export const statusCountsSchema = z.record(z.string(), count)

/** Every approved store, also those without a sale in the days chosen. */
export const sellerSalesSchema = storeSalesSchema.extend({ image: z.string(), isActive: z.boolean(), products: count })
export type SellerSales = z.infer<typeof sellerSalesSchema>

/* ---------- Customers ---------- */

export const customerSorts = ['newest', 'name_asc', 'name_desc', 'orders_asc', 'orders_desc'] as const
export const findCustomersSchema = z.object({
  search,
  /** Only those who ordered on this day. */
  orderedOn: day,
  joinedOn: day,
  status: z.enum(['active', 'blocked']).optional(),
  sort: z.enum(customerSorts).default('newest'),
  /** "Choose first": how many to show. */
  first: z.coerce.number().int().min(1).max(LIST_CAP).default(LIST_CAP),
})
export const deskCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  isActive: z.boolean(),
  /** May not order groceries with cash on delivery. */
  isCashBlocked: z.boolean(),
  /** Every grocery order, also the cancelled ones. */
  orders: count,
  /** Only what was delivered. */
  spentPaise: paise,
  joinedAt: z.iso.datetime(),
})
export type DeskCustomer = z.infer<typeof deskCustomerSchema>
export const customerPageSchema = z.object({ customers: z.array(deskCustomerSchema), total: count })
export const customerDetailSchema = deskCustomerSchema.extend({
  /** Where their latest grocery orders went. */
  addresses: z.array(z.object({ label: z.string(), text: z.string() })),
  recent: z.array(z.object({ id: z.uuid(), number: z.string(), store: z.string(), status: z.string(), totalPaise: paise, createdAt: z.iso.datetime() })),
})
export type CustomerDetail = z.infer<typeof customerDetailSchema>
export const customerChangeSchema = z
  .object({ isActive: z.boolean().optional(), isCashBlocked: z.boolean().optional() })
  .refine((change) => Object.values(change).some((value) => value !== undefined), 'Say what to change.')
export type CustomerChange = z.infer<typeof customerChangeSchema>

/* ---------- Store setup ---------- */

/** The company behind Grocery. The admin's printed orders carry it. */
export const businessSchema = z.object({
  companyName: z.string().trim().min(2, 'Enter the company name.').max(50),
  email: z.string().trim().toLowerCase().max(100).pipe(z.email('Enter a valid email.')),
  region: z.literal('India').default('India'),
  phone: phoneSchema,
  address: z.string().trim().max(250).default(''),
  state: z.string().trim().max(50).default(''),
  pincode: z.union([z.literal(''), z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.')]).default(''),
})
export type Business = z.infer<typeof businessSchema>
