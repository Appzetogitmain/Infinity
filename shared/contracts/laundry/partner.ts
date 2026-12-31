import { z } from 'zod'
import { addressSchema } from '../addresses'
import { locationSchema } from '../accounts'
import {
  appointmentSchema, bookableIds, componentSchema, daySchema, drivers, garmentGroups, hourSchema, itemSchema, itemStages, onePhotoSchema, orderCardSchema, orderSchema, paise, photosSchema, places, planSchema, preferenceIds, rateSchema, serviceIds, text, units,
  windowSchema,
} from './index'

/** Contracts of the Vendor app and `/vendor` for Laundry (M12). */

/* ---------- Roles ---------- */

export const roles = ['owner', 'manager', 'receptionist', 'inspector', 'quality', 'production', 'rider', 'professional', 'accountant'] as const
export type Role = (typeof roles)[number]
export const roleNames: Record<Role, string> = {
  owner: 'Owner', manager: 'Manager', receptionist: 'Reception', inspector: 'Inspector', quality: 'Quality lead', production: 'Washing and ironing', rider: 'Own rider', professional: 'Tailor or home professional',
  accountant: 'Accountant',
}
/**
 * own: the business and its payouts. manage: prices, staff, days off. orders: accept and see all orders. counter: walk-ins and money at the counter.
 * inspect: weigh and quote. work: stages of the work. quality: release or send back. ride: journeys. visit: work at the customer. money: earnings.
 */
export const permissions = ['own', 'manage', 'orders', 'counter', 'inspect', 'work', 'quality', 'ride', 'visit', 'money'] as const
export type Permission = (typeof permissions)[number]
const allowed: Record<Role, readonly Permission[]> = {
  owner: permissions,
  manager: ['manage', 'orders', 'counter', 'inspect', 'work', 'quality', 'ride', 'visit'],
  receptionist: ['orders', 'counter'],
  inspector: ['orders', 'inspect'],
  quality: ['orders', 'work', 'quality'],
  production: ['work'],
  rider: ['ride'],
  professional: ['visit', 'work'],
  accountant: ['money'],
}
export const can = (role: Role, permission: Permission) => allowed[role].includes(permission)
/** These people see only what is given to them. */
export const seesOnlyOwn = (role: Role) => role === 'production' || role === 'rider' || role === 'professional'

export const staffSchema = z.object({ id: z.uuid(), phone: z.string(), name: z.string(), role: z.enum(roles), status: z.enum(['invited', 'active', 'removed']), openWork: z.number().int() })
export type StaffDto = z.infer<typeof staffSchema>
export const saveStaffSchema = z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.'), name: text(80).min(2, 'Enter a name.'), role: z.enum(roles).exclude(['owner']),
})
export type SaveStaff = z.infer<typeof saveStaffSchema>
export const inviteSchema = z.object({ id: z.uuid(), role: z.enum(roles), shopName: z.string() })

/* ---------- The shop ---------- */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time such as 09:00.')
const shopFields = z.object({
  name: text(80).min(2, 'Enter the name of the shop.'), about: text(1000).default(''), ownerName: text(80).min(2, 'Enter the name of the owner.'), phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.'),
  addressLine: text(200).min(3, 'Enter the address.'), area: text(80).default(''), city: text(80).min(2, 'Enter the city.'), state: text(80).min(2, 'Enter the state.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'), location: z.object(locationSchema.shape, 'Add the location of the shop: tap "Use my current location".'), photos: photosSchema.default([]), openTime: time, closeTime: time,
  daysOff: z.array(z.number().int().min(0).max(6)).max(6, 'Open on at least one day.').default([]), radiusKm: z.number().int().min(1).max(50), pickupBy: z.enum(drivers), returnBy: z.enum(drivers),
  takesSelfDrop: z.boolean(), takesCash: z.boolean(), isEco: z.boolean().default(false), pickupPaise: paise, returnPaise: paise, freeFromPaise: paise.default(0), minimumPaise: paise.default(0),
  ordersPerWindow: z.number().int().min(0).max(500), gramsPerDay: z.number().int().min(0).max(10_000_000).default(0), guessGrams: z.number().int().min(500).max(50_000).default(5000),
  expressBps: z.number().int().min(0).max(30_000).default(0), expressHours: z.number().int().min(0).max(72).default(0), damagePolicy: text(1000).default(''),
  preferences: z.array(z.object({ id: z.enum(preferenceIds), pricePaise: paise })).max(10).default([]),
})
export const saveShopSchema = shopFields
  .refine(({ openTime, closeTime }) => openTime < closeTime, { path: ['closeTime'], message: 'Closing must be after opening.' })
  .refine(({ expressBps, expressHours }) => !expressBps || expressHours > 0, { path: ['expressHours'], message: 'Say how many hours an express order takes.' })
export type SaveShop = z.input<typeof saveShopSchema>
export type CheckedShop = z.infer<typeof saveShopSchema>

export const shopStates = ['draft', 'pending', 'approved', 'rejected', 'suspended'] as const
export const offeredSchema = z.object({
  service: z.enum(serviceIds), isOn: z.boolean(), approvalStatus: z.enum(['pending', 'approved', 'rejected']), rejectionReason: z.string(), places: z.array(z.enum(places)), hours: z.number().int(), rates: z.number().int(),
})
export type OfferedDto = z.infer<typeof offeredSchema>
export const ownShopSchema = shopFields.extend({
  id: z.uuid(), isActive: z.boolean(), approvalStatus: z.enum(shopStates), rejectionReason: z.string(), rating: z.number(), ratingCount: z.number().int(), role: z.enum(roles), services: z.array(offeredSchema),
  /** What is still missing before it can be sent. Empty when nothing is. */
  missing: z.array(z.string()),
})
export type OwnShop = z.infer<typeof ownShopSchema>

export const saveServicesSchema = z.object({
  services: z.array(z.object({ service: z.enum(serviceIds), places: z.array(z.enum(places)).max(2), hours: z.number().int().min(1).max(2160) })).min(1, 'Choose at least one service.'),
})
export type SaveServices = z.infer<typeof saveServicesSchema>
export const switchSchema = z.object({ isOn: z.boolean() })

export const saveRateSchema = z.object({
  service: z.enum(bookableIds as [string, ...string[]]).pipe(z.enum(serviceIds)), name: text(60).min(2, 'Enter a name.'), group: z.enum(garmentGroups).default('any'), unit: z.enum(units), pricePaise: paise,
  expressPaise: paise.default(0), minimum: z.number().int().min(0).max(1_000_000).default(0), isActive: z.boolean().default(true),
}).refine(({ unit, pricePaise }) => unit === 'quote' || pricePaise > 0, { path: ['pricePaise'], message: 'Enter a price.' })
export type SaveRate = z.infer<typeof saveRateSchema>
export const savePlanSchema = planSchema.omit({ id: true }).extend({
  name: text(60).min(2, 'Enter a name.'), about: text(300).default(''), pricePaise: paise.min(100, 'Enter a price.'), days: z.number().int().min(7).max(366), grams: z.number().int().min(0).max(1_000_000),
  pieces: z.number().int().min(0).max(1000), pickups: z.number().int().min(1).max(200), extraKgPaise: paise, maxPauseDays: z.number().int().min(0).max(90),
}).refine(({ grams, pieces }) => grams > 0 || pieces > 0, { path: ['grams'], message: 'Give some weight or some pieces.' })
export type SavePlan = z.infer<typeof savePlanSchema>
export const closureSchema = z.object({ id: z.uuid(), day: daySchema, reason: z.string() })
export const addClosureSchema = z.object({ day: daySchema, reason: text(120).default('') })

export const couponSchema = z.object({
  id: z.uuid(), code: z.string(), percentBps: z.number().int(), amountPaise: z.number().int(), minimumPaise: z.number().int(), fromDay: daySchema, toDay: daySchema, maxUses: z.number().int(), used: z.number().int(),
  isActive: z.boolean(), isOurs: z.boolean(),
})
export type CouponDto = z.infer<typeof couponSchema>
export const saveCouponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/, 'Use 4 to 20 letters and numbers.'), percentBps: z.number().int().min(0).max(10_000), amountPaise: paise, minimumPaise: paise, fromDay: daySchema, toDay: daySchema,
  maxUses: z.number().int().min(1).max(100_000), isActive: z.boolean(),
}).refine((one) => one.percentBps > 0 || one.amountPaise > 0, { path: ['amountPaise'], message: 'Enter a percentage or an amount.' })
  .refine((one) => one.fromDay <= one.toDay, { path: ['toDay'], message: 'The last day is before the first.' })
export type SaveCoupon = z.infer<typeof saveCouponSchema>

/* ---------- Work in the shop ---------- */

export const boardSchema = z.object({
  counts: z.object({
    pending: z.number().int(), pickups: z.number().int(), received: z.number().int(), awaiting: z.number().int(), processing: z.number().int(), ready: z.number().int(), out: z.number().int(), late: z.number().int(),
    visits: z.number().int(), fittings: z.number().int(), subscribers: z.number().int(), claims: z.number().int(),
  }),
  /** Null for people who may not see money. */
  money: z.object({ todayPaise: z.number().int(), duePaise: z.number().int() }).nullable(),
  next: z.array(orderCardSchema),
})
export type Board = z.infer<typeof boardSchema>

export const partnerOrderSchema = orderSchema.extend({
  /** Empty for people who may not see it. */
  customer: z.object({ name: z.string(), phone: z.string() }),
  assignedStaffId: z.uuid().nullable(), offlinePaise: z.number().int(),
  weighings: z.array(z.object({ itemId: z.uuid(), grossGrams: z.number().int(), tareGrams: z.number().int(), at: z.iso.datetime() })),
  workLogs: z.array(z.object({ itemId: z.uuid(), from: z.enum(itemStages), to: z.enum(itemStages), isRework: z.boolean(), note: z.string(), at: z.iso.datetime() })),
  measurements: z.array(z.object({ label: z.string(), unit: z.enum(['cm', 'in']), values: z.record(z.string(), z.number()) })),
})
export type PartnerOrder = z.infer<typeof partnerOrderSchema>

export const shopListSchema = z.object({
  group: z.enum(['new', 'pickup', 'received', 'approval', 'processing', 'ready', 'out', 'visits', 'done', 'cancelled', 'late']).default('new'), search: text(60).default(''),
})
export const scanSchema = z.object({ bagCodes: z.array(text(20).toUpperCase()).min(1, 'Scan at least one bag.').max(60), note: text(300).default(''), operation: z.uuid() })
export type Scan = z.infer<typeof scanSchema>
export const addFoundSchema = z.object({ name: text(120).min(2, 'Say what it is.'), photos: photosSchema.default([]) })
export type AddFound = z.infer<typeof addFoundSchema>

export const inspectSchema = z.object({
  items: z.array(z.object({
    /** Null: found in the bag and not in the order. */
    itemId: z.uuid().nullable(), rateId: z.uuid().nullable(), name: text(60).default(''), service: z.enum(serviceIds), quantity: z.number().int().min(0).max(1_000_000), pieces: z.number().int().min(0).max(1000),
    /** Only for something without a price in the list. */
    quotePaise: paise.nullable().default(null), grossGrams: z.number().int().min(0).max(1_000_000).nullable().default(null), tareGrams: z.number().int().min(0).max(100_000).default(0), tag: text(20).default(''),
    color: text(30).default(''), material: text(40).default(''), condition: text(300).default(''), photos: photosSchema.default([]), components: z.array(componentSchema).max(12).default([]), isAccepted: z.boolean().default(true),
    refusal: text(200).default(''), bagCode: text(20).default(''),
  })).min(1).max(100),
  reason: text(300).default(''), risk: text(300).default(''), photos: photosSchema.default([]), due: windowSchema.nullable().default(null),
})
export type Inspect = z.input<typeof inspectSchema>
export type CheckedInspect = z.infer<typeof inspectSchema>

export const moveItemSchema = z.object({ to: z.enum(itemStages), staffId: z.uuid().nullable().optional(), note: text(300).default('') })
export const checkItemSchema = z.object({ isGood: z.boolean(), note: text(300).default(''), photo: onePhotoSchema.default(''), backTo: z.enum(itemStages).optional() })
  .refine(({ isGood, note }) => isGood || note.length >= 3, { path: ['note'], message: 'Say what is wrong.' })
export const packSchema = z.object({
  bags: z.array(z.object({ code: text(20).toUpperCase().min(1), rack: text(20).default(''), items: z.array(z.object({ itemId: z.uuid(), packed: z.number().int().min(0), returned: z.number().int().min(0).default(0), missing: z.number().int().min(0).default(0) })) })).min(1).max(30),
})
export type Pack = z.infer<typeof packSchema>
export const sendOutSchema = z.object({ bagCodes: z.array(z.string()).max(60).default([]), staffId: z.uuid().nullable().default(null), window: windowSchema.nullable().default(null) })
export const releaseSchema = z.object({ code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.'), operation: z.uuid() })
export const startVisitSchema = z.object({ code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.') })
export const finishVisitSchema = z.object({ photos: photosSchema.default([]), note: text(500).default(''), spentPaise: paise.default(0) })
export const assignSchema = z.object({ staffId: z.uuid().nullable() })
export const addAppointmentSchema = z.object({ kind: z.enum(['measure', 'fitting']), place: z.enum(places), day: daySchema, hour: hourSchema, staffId: z.uuid().nullable().default(null) })
export const closeAppointmentSchema = z.object({ status: z.enum(['done', 'missed', 'cancelled']), notes: text(1000).default('') })
export const newDueSchema = z.object({ due: windowSchema, reason: text(300).min(3, 'Tell the customer why.') })

/** One piece of work in the shop. No customer and no price: the people who wash do not need them. */
export const workItemSchema = z.object({
  orderId: z.uuid(), number: z.string(), dueAt: z.iso.datetime(), isExpress: z.boolean(), preferences: z.array(z.enum(preferenceIds)), note: z.string(), item: itemSchema,
})
export type WorkItem = z.infer<typeof workItemSchema>
export const calendarQuerySchema = z.object({ from: daySchema, to: daySchema }).refine(({ from, to }) => from <= to, { path: ['to'], message: 'The last day is before the first.' })
export const calendarSchema = z.object({
  visits: z.array(orderCardSchema.extend({ customerName: z.string(), address: z.string(), assignedStaffId: z.uuid().nullable() })),
  appointments: z.array(appointmentSchema.extend({ orderId: z.uuid(), number: z.string(), customerName: z.string(), staffId: z.uuid().nullable() })),
})
export type CalendarDto = z.infer<typeof calendarSchema>
export const reportSchema = z.object({
  orders: z.number().int(), grossPaise: z.number().int(), averagePaise: z.number().int(), grams: z.number().int(), counterPaise: z.number().int(), late: z.number().int(), rewashes: z.number().int(), cancelled: z.number().int(),
  days: z.array(z.object({ day: daySchema, orders: z.number().int(), grossPaise: z.number().int() })), services: z.array(z.object({ service: z.enum(serviceIds), orders: z.number().int(), paise: z.number().int() })),
})
export type ReportDto = z.infer<typeof reportSchema>

/* ---------- Counter ---------- */

/** A plan that is paid at the counter. The customer needs the app, because the plan is used there. */
export const sellPlanSchema = z.object({ phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.'), startDay: daySchema, method: z.enum(['cash', 'upi']) })
export type SellPlan = z.infer<typeof sellPlanSchema>

export const walkInSchema = z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.'), name: text(80).min(2, 'Enter the name.'), lines: z.array(z.object({ rateId: z.uuid(), quantity: z.number().int().min(1).max(1_000_000) })).min(1).max(60),
  isExpress: z.boolean().default(false), preferences: z.array(z.enum(preferenceIds)).default([]), bags: z.number().int().min(1).max(30).default(1), note: text(500).default(''), due: windowSchema,
  returnAddress: addressSchema.nullable().default(null), paidPaise: paise.default(0), method: z.enum(['cash', 'upi']).default('cash'),
})
export type WalkIn = z.input<typeof walkInSchema>
export type CheckedWalkIn = z.infer<typeof walkInSchema>
export const takeMoneySchema = z.object({ amountPaise: paise.min(1, 'Enter an amount.'), method: z.enum(['cash', 'upi']), note: text(120).default(''), operation: z.uuid() })
export type TakeMoney = z.infer<typeof takeMoneySchema>
export const receiptSchema = z.object({ id: z.uuid(), orderId: z.uuid(), number: z.string(), method: z.enum(['cash', 'upi']), amountPaise: z.number().int(), note: z.string(), createdAt: z.iso.datetime() })

export const customerSchema = z.object({ id: z.string(), name: z.string(), phone: z.string(), orders: z.number().int(), spentPaise: z.number().int(), lastAt: z.iso.datetime(), isSubscriber: z.boolean() })
export type CustomerDto = z.infer<typeof customerSchema>
export const subscriberSchema = z.object({
  id: z.uuid(), customer: z.object({ name: z.string(), phone: z.string() }), name: z.string(), status: z.string(), endDay: daySchema, leftGrams: z.number().int(), leftPieces: z.number().int(), leftPickups: z.number().int(),
  isPaused: z.boolean(), weekdays: z.array(z.number().int()),
})
export type SubscriberDto = z.infer<typeof subscriberSchema>

/* ---------- Money ---------- */

export const earningsSchema = z.object({
  servicePaise: z.number().int(), plansPaise: z.number().int(), journeysPaise: z.number().int(), commissionPaise: z.number().int(), refundsPaise: z.number().int(), earnedPaise: z.number().int(),
  /** Taken by the shop itself, already in its hands. */
  offlinePaise: z.number().int(), paidPaise: z.number().int(), duePaise: z.number().int(), laterPaise: z.number().int(),
  payouts: z.array(z.object({ id: z.uuid(), amountPaise: z.number().int(), reference: z.string(), note: z.string(), createdAt: z.iso.datetime() })), receipts: z.array(receiptSchema),
})
export type Earnings = z.infer<typeof earningsSchema>
export const shopAnswerSchema = z.object({ answer: text(1000).min(3, 'Write an answer.') })
export const ownRatesSchema = z.array(rateSchema)
