import { z } from 'zod'
import { locationSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import { couponCodeSchema } from './coupons'

/** What a salon sells besides visits: packages and memberships (F11, F15), products (F12) and courses (F14). */
const text = (max: number) => z.string().trim().max(max)
/** An online payment is at least one rupee. */
const price = paiseSchema.min(100, 'Enter a price of at least ₹1.').max(10_000_000, 'This price is too high.')
const shared = {
  name: text(80).min(2, 'Enter a name.'),
  description: text(1000).default(''),
  image: imageSchema.default(''),
  isActive: z.boolean().default(true),
}
const saved = { id: z.uuid(), salonId: z.uuid(), name: z.string(), description: z.string(), image: z.string(), isActive: z.boolean() }

/* ---------- Packages and memberships ---------- */

export const planKinds = ['package', 'membership'] as const
export type PlanKind = (typeof planKinds)[number]
const planSessionSchema = z.object({ serviceId: z.uuid(), optionId: z.string().min(1).max(40), count: z.number().int().min(1).max(60) })

/** Paid before. It gives a number of visits, and a membership also a lower price on everything else. */
export const planInputSchema = z
  .object({
    ...shared,
    kind: z.enum(planKinds),
    pricePaise: price,
    /** Counted from the day it is paid. */
    validDays: z.number().int().min(1, 'At least 1 day.').max(730, 'At most 730 days.'),
    discountBps: z.number().int().min(0).max(9_000).default(0),
    sessions: z.array(planSessionSchema).min(1, 'Add at least one service.').max(20),
  })
  .refine((p) => new Set(p.sessions.map((s) => `${s.serviceId} ${s.optionId}`)).size === p.sessions.length, {
    path: ['sessions'], message: 'A service is in the list twice.',
  })
  .refine((p) => p.sessions.reduce((sum, { count }) => sum + count, 0) <= 100, { path: ['sessions'], message: 'At most 100 visits.' })
  .refine((p) => p.kind === 'membership' || p.discountBps === 0, { path: ['discountBps'], message: 'Only a membership has a discount.' })
export type PlanInput = z.infer<typeof planInputSchema>
export const planSchema = z.object({
  ...saved,
  kind: z.enum(planKinds),
  pricePaise: z.number().int(),
  validDays: z.number().int(),
  discountBps: z.number().int(),
  sessions: z.array(planSessionSchema.extend({ name: z.string(), option: z.string() })),
  /** What its visits cost one by one. */
  worthPaise: z.number().int(),
})
export type PlanDto = z.infer<typeof planSchema>

/* ---------- Products, collected at the salon ---------- */

export const productInputSchema = z.object({
  ...shared,
  brand: text(60).default(''),
  /** "100 ml" */
  size: text(40).default(''),
  pricePaise: price,
  stock: z.number().int().min(0).max(100_000),
})
export type ProductInput = z.infer<typeof productInputSchema>
export const productSchema = z.object({ ...saved, brand: z.string(), size: z.string(), pricePaise: z.number().int(), stock: z.number().int() })
export type ProductDto = z.infer<typeof productSchema>

/* ---------- Beauty academy ---------- */

export const courseInputSchema = z
  .object({
    ...shared,
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    /** "Monday to Friday, 11 am to 1 pm" */
    timing: text(120).default(''),
    certificate: text(120).default(''),
    seats: z.number().int().min(1, 'At least 1 seat.').max(1_000),
    /** 0: free. */
    pricePaise: z.union([z.literal(0), price]),
    /** Full price back until this many days before the start. */
    freeCancelDays: z.number().int().min(0).max(90).default(0),
  })
  .refine((c) => c.endDate >= c.startDate, { path: ['endDate'], message: 'The end is before the start.' })
export type CourseInput = z.infer<typeof courseInputSchema>
export const courseSchema = z.object({
  ...saved,
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  timing: z.string(),
  certificate: z.string(),
  seats: z.number().int(),
  seatsLeft: z.number().int(),
  pricePaise: z.number().int(),
  freeCancelDays: z.number().int(),
})
export type CourseDto = z.infer<typeof courseSchema>

export const shopSchema = z.object({
  plans: z.array(planSchema),
  products: z.array(productSchema),
  courses: z.array(courseSchema),
  /** Home delivery of the products of one salon, from its location. Null: they are only collected. */
  delivery: z.object({ feePaise: z.number().int(), radiusKm: z.number(), location: locationSchema }).nullable().default(null),
})
export type ShopDto = z.infer<typeof shopSchema>
/** What all salons near the customer sell, the nearest salon first. */
export const marketSchema = shopSchema.extend({
  salons: z.array(z.object({ id: z.uuid(), name: z.string(), area: z.string(), distanceKm: z.number().nullable() })),
})
export type MarketDto = z.infer<typeof marketSchema>

/* ---------- Buying ---------- */

const buy = { salonId: z.uuid(), /** What the customer saw. A different price now is refused. */ expectedTotalPaise: paiseSchema }
export const buySchema = z.discriminatedUnion('kind', [
  z.object({ ...buy, kind: z.literal('plan'), planId: z.uuid() }),
  z.object({ ...buy, kind: z.literal('course'), courseId: z.uuid() }),
  z.object({
    ...buy,
    kind: z.literal('product'),
    /** "salon" is later: at the salon, or in cash at the door. */
    payBy: z.enum(['online', 'salon']),
    couponCode: couponCodeSchema,
    /** Home delivery. Null: the customer collects it at the salon. */
    address: addressSchema.nullable().default(null),
    lines: z
      .array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(20) }))
      .min(1, 'Choose a product.')
      .max(20)
      .refine((lines) => new Set(lines.map(({ productId }) => productId)).size === lines.length, 'A product is in the list twice.'),
  }),
])
export type Buy = z.infer<typeof buySchema>

export const saleKinds = ['plan', 'product', 'course'] as const
export type SaleKind = (typeof saleKinds)[number]
/** One package, product or course of any salon, for the admin. */
export const shopItemSchema = z.object({
  ...saved, kind: z.enum(saleKinds), salonName: z.string(), pricePaise: z.number().int(),
})
export type ShopItemDto = z.infer<typeof shopItemSchema>
export const shopItemUpdateSchema = z.object({ description: text(1000) })
/**
 * A plan is "active", a product order "placed" and then "ready", and a seat in a course "enrolled".
 * The three states after "ready" are those of a delivery partner.
 */
export const saleStates = ['awaiting_payment', 'active', 'placed', 'ready', 'reached_pickup', 'picked_up', 'reached_drop', 'enrolled', 'completed', 'expired', 'cancelled'] as const
export type SaleState = (typeof saleStates)[number]

export const saleSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  kind: z.enum(saleKinds),
  status: z.enum(saleStates),
  name: z.string(),
  salon: z.object({ id: z.uuid(), name: z.string(), addressLine: z.string(), phone: z.string() }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  lines: z.array(z.object({ name: z.string(), quantity: z.number().int(), pricePaise: z.number().int() })),
  /** The visits of a plan. */
  sessions: z.array(
    z.object({
      serviceId: z.uuid(), optionId: z.string(), name: z.string(), option: z.string(),
      left: z.number().int(), booked: z.number().int(), used: z.number().int(),
    })
  ),
  discountBps: z.number().int(),
  /** What the customer pays, after the coupon. */
  totalPaise: z.number().int(),
  couponCode: z.string().default(''),
  couponPaise: z.number().int().default(0),
  paidPaise: z.number().int(),
  duePaise: z.number().int(),
  /** Only for home delivery. */
  delivery: z
    .object({
      address: addressSchema,
      feePaise: z.number().int(),
      distanceKm: z.number(),
      /** The customer says it at the door. Nobody else sees it. */
      code: z.string().nullable(),
      rider: z.object({ name: z.string(), phone: z.string(), vehicleNumber: z.string() }).nullable(),
    })
    .nullable()
    .default(null),
  payBy: z.enum(['online', 'salon']),
  refundPaise: z.number().int(),
  /** What goes back if the customer cancels now. Null: it can no longer be cancelled. */
  cancelRefundPaise: z.number().int().nullable(),
  answerBy: z.iso.datetime().nullable(),
  /** The start of a course. */
  startsAt: z.iso.datetime().nullable(),
  /** The end of a plan or a course. */
  expiresAt: z.iso.datetime().nullable(),
  reason: z.string(),
  createdAt: z.iso.datetime(),
})
export type SaleDto = z.infer<typeof saleSchema>

export const listSalesSchema = z.object({
  kind: z.enum(saleKinds).optional(),
  status: z.enum(saleStates).optional(),
  salonId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
})
export type ListSales = z.infer<typeof listSalesSchema>
/** How the rest was paid when the product was collected. Null: nothing was left to pay. */
export const handOverSchema = z.object({
  paidBy: z.enum(['cash', 'upi', 'card']).nullable().default(null),
  /** The code of the customer, when the salon brings a home delivery itself. */
  otp: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.').optional(),
})
export const endSaleSchema = z.object({ reason: text(300).min(3, 'Enter a reason.') })
