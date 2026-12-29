import { z } from 'zod'
import { addressSchema } from '../addresses'
import { uploadedFileSchema } from '../files'
import { garmentGroups, places, preferenceIds, serviceIds, units, itemStages } from './catalog'
import { holders, laundryStates, legs, quoteStates, taskStates } from './states'

// By name: `npm run dev` of the backend does not find names behind `export *`.
export {
  serviceIds, units, unitNames, isMeasured, places, itemStages, stageNames, services, bookableIds, stagesOf, nextStage, garmentGroups, preferenceIds,
  preferenceNames, conflictIn, chargedQuantity, unitPrice, linePrice, billOf, balanceAfter, covered, quantityText,
} from './catalog'
export type {
  ServiceId, Unit, Place, ItemStage, GarmentGroup, PreferenceId, Rate, Fees, Bill,
} from './catalog'
export {
  laundryStates, stateNames, isOver, canCancel, canAskBack, legs, taskStates, quoteStates, holders,
} from './states'
export type {
  LaundryState, Leg, TaskState, QuoteState, Holder,
} from './states'

/** Contracts of Laundry & Lifestyle (M12): what customers see and send. Money is whole paise, a day is a day in India. */

export const text = (max: number) => z.string().trim().max(max)
export const daySchema = z.iso.date()
export const hourSchema = z.number().int().refine((hour) => [8, 10, 12, 14, 16, 18].includes(hour), 'Choose a time.')
export const windowSchema = z.object({ day: daySchema, hour: hourSchema })
export type Window = z.infer<typeof windowSchema>
/** "10 am - 12 pm" */
export const hourText = (hour: number) => {
  const one = (at: number) => `${at % 12 || 12} ${at < 12 ? 'am' : 'pm'}`
  return `${one(hour)} - ${one(hour + 2)}`
}
/** The path of a photo that was sent to our server before, never an address somewhere else. */
export const photoSchema = uploadedFileSchema.shape.path
export const photosSchema = z.array(photoSchema).max(6)
/** One photo, or none. */
export const onePhotoSchema = z.union([z.literal(''), photoSchema])
export const paise = z.number().int().min(0).max(100_000_00)
export const drivers = ['infinity', 'own', 'counter'] as const
export type DrivenBy = (typeof drivers)[number]

/* ---------- Shops ---------- */

export const rateSchema = z.object({
  id: z.uuid(), service: z.enum(serviceIds), name: z.string(), group: z.enum(garmentGroups), unit: z.enum(units), pricePaise: z.number().int(), expressPaise: z.number().int(),
  minimum: z.number().int(), isActive: z.boolean(),
})
export type RateDto = z.infer<typeof rateSchema>

export const planSchema = z.object({
  id: z.uuid(), name: z.string(), about: z.string(), pricePaise: z.number().int(), days: z.number().int(), grams: z.number().int(), pieces: z.number().int(), pickups: z.number().int(),
  extraKgPaise: z.number().int(), maxPauseDays: z.number().int(), isActive: z.boolean(),
})
export type PlanDto = z.infer<typeof planSchema>

export const shopCardSchema = z.object({
  id: z.uuid(), name: z.string(), photo: z.string(), area: z.string(), city: z.string(), rating: z.number(), ratingCount: z.number().int(), distanceKm: z.number(),
  isOpen: z.boolean(), isEco: z.boolean(), hasExpress: z.boolean(), hasPlans: z.boolean(), isFavourite: z.boolean(), services: z.array(z.enum(serviceIds)),
  /** The lowest price, of the service that was asked for or of all. */
  from: z.object({ pricePaise: z.number().int(), unit: z.enum(units) }).nullable(),
  /** The shortest time of its services. */
  hours: z.number().int(), minimumPaise: z.number().int(), pickupPaise: z.number().int(), freeFromPaise: z.number().int(), nextPickup: windowSchema.nullable(),
})
export type ShopCard = z.infer<typeof shopCardSchema>

export const reviewSchema = z.object({ id: z.uuid(), name: z.string(), stars: z.number().int(), text: z.string(), reply: z.string(), createdAt: z.iso.datetime() })
export type ReviewDto = z.infer<typeof reviewSchema>

export const shopPageSchema = shopCardSchema.extend({
  about: z.string(), address: z.string(), phone: z.string(), location: z.object({ latitude: z.number(), longitude: z.number() }), photos: z.array(z.string()), openTime: z.string(),
  closeTime: z.string(), daysOff: z.array(z.number().int()), pickupBy: z.enum(drivers), returnBy: z.enum(drivers), takesSelfDrop: z.boolean(), takesCash: z.boolean(), returnPaise: z.number().int(),
  expressBps: z.number().int(), expressHours: z.number().int(), damagePolicy: z.string(), guessGrams: z.number().int(),
  offers: z.array(z.object({ service: z.enum(serviceIds), places: z.array(z.enum(places)), hours: z.number().int() })),
  rates: z.array(rateSchema), plans: z.array(planSchema), reviews: z.array(reviewSchema),
  /** What each wish costs here. One that is not in it is not offered. */
  preferences: z.array(z.object({ id: z.enum(preferenceIds), pricePaise: z.number().int() })),
})
export type ShopPage = z.infer<typeof shopPageSchema>

export const findShopsSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180), service: z.enum(serviceIds).optional(), search: text(60).default(''),
  sort: z.enum(['near', 'rating', 'price']).default('near'),
  /** Only shops with a price of this kind, and that price on their card. */
  unit: z.enum(units).optional(),
  /** Comma separated: "open,express,plans,eco,free,fast,saved". */
  only: text(80).default('').transform((value) => value.split(',').filter(Boolean)),
})
export type FindShops = z.infer<typeof findShopsSchema>
export const matchQuerySchema = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180), service: z.enum(serviceIds) })
export type MatchQuery = z.infer<typeof matchQuerySchema>
/** The shop that can come and finish first. Null: nobody comes to this place. */
export const matchSchema = z.object({ shop: shopCardSchema, start: windowSchema }).nullable()
export type Match = NonNullable<z.infer<typeof matchSchema>>

/* ---------- Cart and booking ---------- */

export const cartLineSchema = z.object({ rateId: z.uuid(), quantity: z.number().int().min(1).max(1_000_000), note: text(200).default('') })
export type CartLine = z.infer<typeof cartLineSchema>

export const cartSchema = z.object({
  shopId: z.uuid(),
  kind: z.enum(['collect', 'visit']),
  lines: z.array(cartLineSchema).min(1, 'Choose at least one service.').max(60),
  /** False: "I do not know the weight". The bill then always needs a yes. */
  isFirm: z.boolean().default(true),
  isExpress: z.boolean().default(false),
  preferences: z.array(z.enum(preferenceIds)).max(10).default([]),
  /** The customer brings or fetches it. */
  isSelfDrop: z.boolean().default(false),
  isSelfCollect: z.boolean().default(false),
  subscriptionId: z.uuid().nullable().default(null),
  coupon: text(20).toUpperCase().default(''),
  pickupAddress: addressSchema.nullable().default(null),
  returnAddress: addressSchema.nullable().default(null),
  start: windowSchema.nullable().default(null),
})
export type Cart = z.input<typeof cartSchema>
export type CheckedCart = z.infer<typeof cartSchema>

export const billSchema = z.object({
  servicePaise: z.number().int(), pickupPaise: z.number().int(), returnPaise: z.number().int(), platformPaise: z.number().int(), discountPaise: z.number().int(), totalPaise: z.number().int(),
})
/** The next days, with the windows that still have room. */
export const daysSchema = z.array(z.object({ day: daySchema, hours: z.array(z.number().int()) }))
export const previewSchema = z.object({
  lines: z.array(z.object({ rateId: z.uuid(), name: z.string(), quantity: z.number().int(), unit: z.enum(units), linePaise: z.number().int(), covered: z.number().int() })),
  preferencePaise: z.number().int(), bill: billSchema, coveredPaise: z.number().int(),
  /** The return when the chosen window is kept. Null before one is chosen. */
  due: windowSchema.nullable(),
  days: daysSchema,
  tripFeePaise: z.number().int(),
  /** Why it cannot be booked. Empty when it can. */
  problem: z.string(),
})
export type Preview = z.infer<typeof previewSchema>

export const bookSchema = cartSchema.extend({
  start: windowSchema, bags: z.number().int().min(1).max(30).default(1), note: text(500).default(''), photos: photosSchema.default([]), payBy: z.enum(['online', 'cash']).default('online'),
  spendLimitPaise: paise.default(0),
  /** The total the customer saw. Another one is refused, so a price never changes unseen. */
  expectedPaise: z.number().int().min(0),
})
export type Book = z.input<typeof bookSchema>
export type CheckedBook = z.infer<typeof bookSchema>

/* ---------- An order ---------- */

export const componentSchema = z.object({ name: text(40).min(1), count: z.number().int().min(1).max(99) })
export const itemSchema = z.object({
  id: z.uuid(), rateId: z.uuid().nullable(), service: z.enum(serviceIds), name: z.string(), unit: z.enum(units), pricePaise: z.number().int(), declared: z.number().int(), accepted: z.number().int().nullable(),
  received: z.number().int(), packed: z.number().int(), returned: z.number().int(), missing: z.number().int(), linePaise: z.number().int(), coveredBy: z.number().int(), tag: z.string(), color: z.string(),
  material: z.string(), condition: z.string(), photos: z.array(z.string()), components: z.array(componentSchema), isAccepted: z.boolean(), refusal: z.string(), stage: z.enum(itemStages),
  isRework: z.boolean(), isChecked: z.boolean(), staffId: z.uuid().nullable(), bagCode: z.string(),
})
export type ItemDto = z.infer<typeof itemSchema>

export const quoteSchema = z.object({
  version: z.number().int(), status: z.enum(quoteStates), oldPaise: z.number().int(), totalPaise: z.number().int(), bill: billSchema, dueAt: z.iso.datetime(), reason: z.string(), risk: z.string(),
  photos: z.array(z.string()), answer: z.string(), createdAt: z.iso.datetime(),
  lines: z.array(z.object({ itemId: z.uuid(), name: z.string(), unit: z.enum(units), before: z.number().int(), quantity: z.number().int(), beforePaise: z.number().int(), pricePaise: z.number().int(), isAccepted: z.boolean(), note: z.string() })),
})
export type QuoteDto = z.infer<typeof quoteSchema>

export const taskSchema = z.object({
  id: z.uuid(), leg: z.enum(legs), attempt: z.number().int(), by: z.enum(drivers), status: z.enum(taskStates), windowAt: z.iso.datetime(), bagCodes: z.array(z.string()), failReason: z.string(),
  rider: z.object({ name: z.string(), phone: z.string(), location: z.object({ latitude: z.number(), longitude: z.number() }).nullable() }).nullable(),
  /** Only the customer reads it, and only while this journey runs. */
  code: z.string(), doneAt: z.iso.datetime().nullable(),
})
export type TaskDto = z.infer<typeof taskSchema>

export const bagSchema = z.object({ code: z.string(), kind: z.enum(['in', 'out']), holder: z.enum(holders), rack: z.string(), isMissing: z.boolean() })
export const claimProblems = ['missing', 'extra', 'wrong_item', 'lost_bag', 'tear', 'colour', 'shrunk', 'stain', 'poor_finish', 'wrong_bill', 'late', 'other'] as const
export const problemNames: Record<(typeof claimProblems)[number], string> = {
  missing: 'Something is missing', extra: 'Something that is not mine', wrong_item: 'Wrong garment', lost_bag: 'A bag is lost', tear: 'Torn or damaged', colour: 'Colour faded or ran', shrunk: 'It shrank',
  stain: 'Stain is still there', poor_finish: 'Not cleaned or ironed well', wrong_bill: 'The bill is wrong', late: 'It came late', other: 'Something else',
}
export const claimDecisions = ['return', 'rewash', 'correction', 'refund', 'compensation', 'rejected'] as const
export const claimStates = ['open', 'checking', 'decided', 'closed'] as const
export const claimSchema = z.object({
  id: z.uuid(), number: z.string(), orderId: z.uuid(), orderNumber: z.string(), problem: z.enum(claimProblems), itemIds: z.array(z.uuid()), details: z.string(), photos: z.array(z.string()), status: z.enum(claimStates),
  shopAnswer: z.string(), decision: z.union([z.enum(claimDecisions), z.literal('')]), decisionNote: z.string(), refundPaise: z.number().int(), nextUpdateAt: z.iso.datetime(), createdAt: z.iso.datetime(),
  /** The number of the case that is looked at again. Empty for a first case. */
  reviewOf: z.string(), canReview: z.boolean(),
})
export type ClaimDto = z.infer<typeof claimSchema>
/** Money, keys or something else that was in the clothes. */
export const foundSchema = z.object({ name: z.string(), photos: z.array(z.string()), at: z.iso.datetime() })
export type Found = z.infer<typeof foundSchema>

export const appointmentSchema = z.object({
  id: z.uuid(), kind: z.enum(['measure', 'fitting']), place: z.enum(places), startAt: z.iso.datetime(), status: z.enum(['planned', 'done', 'missed', 'cancelled']), notes: z.string(),
})
export type AppointmentDto = z.infer<typeof appointmentSchema>

export const orderCardSchema = z.object({
  id: z.uuid(), number: z.string(), status: z.enum(laundryStates), kind: z.enum(['collect', 'visit']), origin: z.enum(['app', 'counter']),
  shop: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), photo: z.string(), address: z.string() }),
  title: z.string(), startAt: z.iso.datetime(), dueAt: z.iso.datetime(), isLate: z.boolean(), isExpress: z.boolean(), totalPaise: z.number().int(), duePaise: z.number().int(), createdAt: z.iso.datetime(),
})
export type OrderCard = z.infer<typeof orderCardSchema>

export const orderSchema = orderCardSchema.extend({
  pickupBy: z.enum(drivers), returnBy: z.enum(drivers), pickupAddress: addressSchema.nullable(), returnAddress: addressSchema.nullable(), isFirm: z.boolean(), bags: z.number().int(),
  preferences: z.array(z.enum(preferenceIds)), note: z.string(), photos: z.array(z.string()), firstDueAt: z.iso.datetime(), bill: billSchema, preferencePaise: z.number().int(), coveredPaise: z.number().int(),
  estimatePaise: z.number().int(), payBy: z.enum(['online', 'cash']), paidPaise: z.number().int(), refundPaise: z.number().int(), startCode: z.string(), spendLimitPaise: z.number().int(), spentPaise: z.number().int(),
  subscriptionId: z.uuid().nullable(), rewashOf: z.string(), items: z.array(itemSchema), bagList: z.array(bagSchema), quotes: z.array(quoteSchema), tasks: z.array(taskSchema), appointments: z.array(appointmentSchema),
  claims: z.array(claimSchema), review: z.object({ stars: z.number().int(), text: z.string() }).nullable(), hasSplitConsent: z.boolean(), found: z.array(foundSchema),
  events: z.array(z.object({ status: z.enum(laundryStates), reason: z.string(), at: z.iso.datetime() })),
  /** What can be done now, decided by the server. */
  can: z.object({ cancel: z.boolean(), askBack: z.boolean(), move: z.boolean(), pay: z.boolean(), answer: z.boolean(), claim: z.boolean(), review: z.boolean(), pickupAddress: z.boolean(), returnAddress: z.boolean() }),
  cancelRefundPaise: z.number().int(),
  /** What is kept for the trip when the customer says no after somebody came. */
  tripFeePaise: z.number().int(),
})
export type OrderDto = z.infer<typeof orderSchema>

export const answerQuoteSchema = z.object({ answer: z.enum(['approve', 'correct', 'reject']), note: text(300).default('') })
  .refine(({ answer, note }) => answer !== 'correct' || note.length >= 3, { path: ['note'], message: 'Say what should be checked.' })
export type AnswerQuote = z.infer<typeof answerQuoteSchema>
export const reasonSchema = z.object({ reason: text(300).min(3, 'Enter a reason.') })
export const moveOrderSchema = z.object({ start: windowSchema })
export const makeClaimSchema = z.object({
  problem: z.enum(claimProblems), itemIds: z.array(z.uuid()).max(60).default([]), details: text(1000).min(5, 'Tell us what happened.'), photos: photosSchema.default([]),
})
export type MakeClaim = z.infer<typeof makeClaimSchema>
/** A second look at a case that was decided. */
export const askReviewSchema = z.object({ reason: text(1000).min(5, 'Tell us what we should look at again.'), photos: photosSchema.default([]) })
export type AskReview = z.infer<typeof askReviewSchema>
export const changeAddressSchema = z.object({ leg: z.enum(legs), address: addressSchema })
export type ChangeAddress = z.infer<typeof changeAddressSchema>
export const rateOrderSchema = z.object({ stars: z.number().int().min(1).max(5), text: text(500).default('') })
export const listOrdersSchema = z.object({ group: z.enum(['active', 'scheduled', 'completed', 'cancelled']).default('active') })

/* ---------- Plans of a customer ---------- */

export const subscriptionStates = ['awaiting_payment', 'active', 'ended', 'cancelled', 'expired'] as const
export const subscriptionSchema = z.object({
  id: z.uuid(), shop: z.object({ id: z.uuid(), name: z.string() }), name: z.string(), status: z.enum(subscriptionStates), totalPaise: z.number().int(), startDay: daySchema, endDay: daySchema, daysLeft: z.number().int(),
  grams: z.number().int(), usedGrams: z.number().int(), pieces: z.number().int(), usedPieces: z.number().int(), pickups: z.number().int(), usedPickups: z.number().int(), extraKgPaise: z.number().int(),
  isPaused: z.boolean(), pausedDays: z.number().int(), maxPauseDays: z.number().int(), weekdays: z.array(z.number().int()), hour: z.number().int(), address: addressSchema.nullable(), skipped: z.array(daySchema),
  nextPickup: windowSchema.nullable(), uses: z.array(z.object({ orderId: z.uuid(), number: z.string(), grams: z.number().int(), pieces: z.number().int(), pickups: z.number().int(), status: z.string(), at: z.iso.datetime() })),
})
export type SubscriptionDto = z.infer<typeof subscriptionSchema>
export const buyPlanSchema = z.object({ startDay: daySchema, expectedPaise: z.number().int().min(0) })
export const scheduleSchema = z.object({
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).transform((days) => [...new Set(days)].sort()), hour: hourSchema, address: addressSchema.nullable(),
}).refine(({ weekdays, address }) => !weekdays.length || address !== null, { path: ['address'], message: 'Choose an address.' })
export const skipSchema = z.object({ day: daySchema, isSkipped: z.boolean() })

/* ---------- Measurements ---------- */

export const measurementSchema = z.object({
  id: z.uuid(), label: z.string(), unit: z.enum(['cm', 'in']), values: z.record(z.string(), z.number()), shops: z.array(z.object({ id: z.uuid(), name: z.string() })), updatedAt: z.iso.datetime(),
})
export type MeasurementDto = z.infer<typeof measurementSchema>
export const measurementFields = ['Chest', 'Waist', 'Hip', 'Shoulder', 'Sleeve', 'Length', 'Neck', 'Inseam', 'Thigh'] as const
export const saveMeasurementSchema = z.object({
  label: text(40).min(1, 'Enter a name.'), unit: z.enum(['cm', 'in']), values: z.record(text(30).min(1), z.number().min(0.5).max(400)).refine((all) => Object.keys(all).length > 0, 'Enter at least one measurement.'),
  sharedWith: z.array(z.uuid()).max(20).default([]),
})
export type SaveMeasurement = z.infer<typeof saveMeasurementSchema>

/* ---------- First page ---------- */

export const homeSchema = z.object({
  banners: z.array(z.object({ image: z.string(), title: z.string(), text: z.string() })), active: z.array(orderCardSchema), subscription: subscriptionSchema.nullable(),
  coupons: z.array(z.object({ code: z.string(), text: z.string() })), recent: z.array(orderCardSchema),
})
export type HomeDto = z.infer<typeof homeSchema>
