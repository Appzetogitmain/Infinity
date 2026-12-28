import { z } from 'zod'
import { imageSchema } from '../files'
import { restaurantSchema } from './index'

/**
 * Eating at the restaurant: what the owner tells about it, the tables customers book, and the bill.
 * Money is whole paise; percentages are bps: 1000 is 10%.
 */

/** A table can be booked for today and the days after it, this many in all. */
export const DINING_DAYS = 7
export const MAX_SEATS = 2_000
export const PHOTO_MAX_MB = 5
export const amenityChoices = [
  'AC', 'Live Music', 'Rooftop Seating', 'Valet Parking', 'Free Wi-Fi', 'Family Friendly', 'Bar & Cocktails', 'Private Dining Area',
  'Kids High Chairs', 'Wheelchair Accessible', 'Outdoor Lawn', 'DJ Nights', 'Pure Veg Area', 'Candlelight Dinner',
] as const

const text = (max: number) => z.string().trim().max(max)
const money = z.number().int()
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 11:00.')
const photo = imageSchema.refine((value) => value !== '', 'Choose a photo.')
const photos = (max: number) => z.array(photo).max(max, `Add at most ${max} photos.`)

/* ---------- What the owner tells about it ---------- */

const basics = {
  openTime: time,
  /** At or before the opening time: it closes after midnight. */
  closeTime: time,
  seats: z.number().int().min(1, 'Enter the number of seats.').max(MAX_SEATS, 'This is too many seats.'),
}

const setup = {
  ...basics,
  /** The owner's own switch. */
  isEnabled: z.boolean(),
  about: text(1_000),
  amenities: z.array(text(40).min(2, 'Enter at least 2 letters.')).max(30, 'Choose at most 30.'),
  coverImage: imageSchema,
  foodPhotos: photos(10),
  placePhotos: photos(10),
  /** The pages of the printed menu. */
  menuPhotos: photos(20),
}

/** One part is saved at a time, so every field can be left out. */
export const diningChangesSchema = z.object(setup).partial().strict()
export type DiningChanges = z.infer<typeof diningChangesSchema>

const shown = {
  /** "" and 0 until the owner fills them in. */
  openTime: z.string(),
  closeTime: z.string(),
  seats: z.number().int(),
  about: z.string(),
  amenities: z.array(z.string()),
  coverImage: z.string(),
  foodPhotos: z.array(z.string()),
  placePhotos: z.array(z.string()),
  menuPhotos: z.array(z.string()),
}

/** Dining is locked until the owner asks for it and an admin approves. A refused owner can ask again. */
export const diningAccess = ['locked', 'requested', 'approved', 'rejected'] as const

export const diningSchema = z.object({
  ...shown,
  access: z.enum(diningAccess),
  /** Why the admin refused. */
  rejectReason: z.string(),
  isEnabled: z.boolean(),
  /** The admin's switch to pause it after the approval. */
  isAllowed: z.boolean(),
  /** The GST that goes on every bill now. */
  gstBps: z.number().int(),
})
export type DiningDto = z.infer<typeof diningSchema>

/** What customers see. `rating` is 0 without a review. */
export const diningPlaceSchema = z.object({
  restaurant: restaurantSchema,
  dining: z.object({ ...shown, rating: z.number(), ratingCount: z.number().int() }),
})
export type DiningPlaceDto = z.infer<typeof diningPlaceSchema>

export const browseDiningSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
})

/* ---------- Bookings ---------- */

export const diningStates = [
  /** At once when the customer books. */
  'confirmed',
  /** The restaurant has sent the bill. `payment` says whether it is paid. */
  'billed',
  'cancelled_by_customer',
  'cancelled_by_restaurant',
  'no_show',
] as const
export type DiningState = (typeof diningStates)[number]
export const diningPayments = ['none', 'due', 'paid', 'not_needed'] as const

/** `time` is the Indian time on the clock. One after midnight of a late closing belongs to the evening of `date`. */
export const tableTimeQuerySchema = z.object({ date: z.iso.date(), time, guests: z.coerce.number().int().min(1).max(MAX_SEATS) })
/** `startsAt` is what to book. When it is null, `problem` tells the customer why. */
export const tableTimeSchema = z.object({ startsAt: z.iso.datetime().nullable(), problem: z.string() })

export const bookTableSchema = z.object({
  restaurantId: z.uuid(),
  startsAt: z.iso.datetime(),
  /** At most the seats of the restaurant that are free then. */
  guests: z.number().int().min(1).max(MAX_SEATS),
  note: text(300).default(''),
})
export type BookTable = z.infer<typeof bookTableSchema>

export const tableStatusSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('no_show') }),
  z.object({ to: z.literal('cancelled_by_restaurant'), reason: text(200).min(3, 'Tell the customer why.') }),
])
export type TableStatus = z.infer<typeof tableStatusSchema>

const billItemSchema = z.object({
  name: text(80).min(1, 'Write the name of the dish.'),
  pricePaise: money.min(1, 'Enter the price.').max(100_000_000, 'This price is too high.'),
})
/** The dishes with their prices, without tax. The GST is the admin's, see `diningSettingsSchema`. */
export const tableBillSchema = z.object({
  items: z
    .array(billItemSchema)
    .min(1, 'Add a dish.')
    .max(100, 'Add at most 100 dishes.')
    .refine((items) => items.reduce((sum, { pricePaise }) => sum + pricePaise, 0) >= 100, 'The bill is at least ₹1.')
    .refine((items) => items.reduce((sum, { pricePaise }) => sum + pricePaise, 0) <= 100_000_000, 'This amount is too high.'),
})
export type TableBill = z.infer<typeof tableBillSchema>

export const tableReviewSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(500).default('') })

/** `items` is empty on a bill from before the dishes were written down. */
const billSchema = z.object({ items: z.array(billItemSchema), foodPaise: money, gstBps: z.number().int(), gstPaise: money, totalPaise: money })
const bookingFields = {
  id: z.uuid(),
  /** Such as "DIN-0047". */
  number: z.string(),
  status: z.enum(diningStates),
  startsAt: z.iso.datetime(),
  guests: z.number().int(),
  note: z.string(),
  /** Why it was cancelled. */
  reason: z.string(),
  restaurant: z.object({ id: z.uuid(), name: z.string(), address: z.string(), phone: z.string(), image: z.string() }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  bill: billSchema.nullable(),
  payment: z.enum(diningPayments),
  /** "online" and "wallet" are paid in the app, "cash" at the restaurant itself. */
  paymentMethod: z.enum(['', 'online', 'wallet', 'cash']),
  paidAt: z.iso.datetime().nullable(),
  review: z.object({ rating: z.number().int(), comment: z.string(), createdAt: z.iso.datetime(), isHidden: z.boolean() }).nullable(),
  createdAt: z.iso.datetime(),
}
export const tableBookingSchema = z.object(bookingFields)
export type TableBookingDto = z.infer<typeof tableBookingSchema>

/* ---------- Admin ---------- */

export const adminTableBookingSchema = z.object({
  ...bookingFields,
  commissionBps: z.number().int(),
  /** Filled when the bill is paid. */
  commissionPaise: money.nullable(),
  restaurantPaise: money.nullable(),
})
export type AdminTableBookingDto = z.infer<typeof adminTableBookingSchema>

export const adminDiningSchema = z.object({
  ...diningSchema.omit({ gstBps: true }).shape,
  restaurantId: z.uuid(),
  name: z.string(),
  image: z.string(),
  area: z.string(),
  phone: z.string(),
  requestedAt: z.iso.datetime().nullable(),
  rating: z.number(),
  ratingCount: z.number().int(),
  bookings: z.number().int(),
  paidBills: z.number().int(),
  /** What the restaurant earned online, less our commission on bills paid to the restaurant itself. Below zero it owes us. */
  settlementPaise: money,
  /** Null: the commission of the restaurant's orders. */
  ownCommissionBps: z.number().int().nullable(),
  commissionBps: z.number().int(),
})
export type AdminDiningDto = z.infer<typeof adminDiningSchema>

export const adminDiningChangesSchema = z
  .object({ ...basics, isAllowed: z.boolean(), commissionBps: z.number().int().min(0).max(10_000).nullable() })
  .partial()
  .strict()
export type AdminDiningChanges = z.infer<typeof adminDiningChangesSchema>
export const answerDiningSchema = z.discriminatedUnion('to', [
  /** Our part of the total bill. */
  z.object({ to: z.literal('approved'), commissionBps: z.number().int().min(0).max(10_000, 'Enter at most 100%.') }),
  z.object({ to: z.literal('rejected'), reason: text(200).min(3, 'Tell the restaurant why.') }),
])
export type AnswerDining = z.infer<typeof answerDiningSchema>
/** One GST for the bills of every restaurant. */
export const diningSettingsSchema = z.object({ gstBps: z.number().int().min(0).max(10_000, 'Enter at most 100%.') })
export type DiningSettings = z.infer<typeof diningSettingsSchema>
export const hideTableReviewSchema = z.object({ isHidden: z.boolean() })
