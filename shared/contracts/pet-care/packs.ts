import { z } from 'zod'
import { paiseSchema } from '../orders'
import { daySchema, petSchema } from './index'

/**
 * Contracts for packs (M08, release 2): days of daycare or lessons that are paid before, with an end date.
 * What is left is the sum of the entries, which are never changed. Money is whole paise.
 */

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()

export const packStates = ['awaiting_payment', 'active', 'finished', 'cancelled', 'expired'] as const
export type PackState = (typeof packStates)[number]
export const packKinds = ['daycare', 'training'] as const
export type PackKind = (typeof packKinds)[number]

/** What a daycare sells, such as 12 days within a month. */
export const packOfferInputSchema = z.object({
  spaceId: z.uuid('Choose the space.'),
  name: text(80).min(2, 'Enter a name.'),
  units: z.number().int().min(2, 'At least 2 days.').max(60, 'At most 60 days.'),
  /** It ends this many days after the payment. */
  validDays: z.number().int().min(7, 'At least 7 days.').max(365, 'At most 365 days.'),
  pricePaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000),
  isActive: z.boolean().default(true),
}).refine((v) => v.units <= v.validDays, { path: ['validDays'], message: 'There are more days in the pack than days to use them.' })
export type PackOfferInput = z.infer<typeof packOfferInputSchema>
export const packOfferSchema = z.object({ ...packOfferInputSchema.shape, id: z.uuid(), spaceName: z.string() })
export type PackOffer = z.infer<typeof packOfferSchema>

/** Offers a pet can buy: only where it has passed the trial. */
export const packOffersQuerySchema = z.object({ petId: z.uuid() })
export const packChoiceSchema = z.object({ ...packOfferSchema.shape, provider: z.object({ id: z.uuid(), name: z.string(), area: z.string() }), dayPaise: paise })
export type PackChoice = z.infer<typeof packChoiceSchema>

export const buyPackSchema = z.object({ offerId: z.uuid(), petId: z.uuid(), expectedTotalPaise: paiseSchema })
export type BuyPack = z.infer<typeof buyPackSchema>

/** "missed" is a lesson the owner did not come to. "returned" was paid back, "expired" was not used in time. */
export const packEntryKinds = ['bought', 'used', 'missed', 'returned', 'expired'] as const
export type PackEntryKind = (typeof packEntryKinds)[number]
export const packEntrySchema = z.object({ kind: z.enum(packEntryKinds), units: z.number().int(), note: z.string(), at })

export const packSchema = z.object({
  id: z.uuid(),
  kind: z.enum(packKinds),
  status: z.enum(packStates),
  name: z.string(),
  pet: petSchema.pick({ id: true, name: true, photo: true, species: true }),
  provider: z.object({ id: z.uuid(), name: z.string(), phone: z.string() }),
  space: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  units: z.number().int(),
  /** Not used yet. Booked days are still in here: a day is used when the pet arrives. */
  left: z.number().int(),
  /** Booked and not used yet. */
  booked: z.number().int(),
  validDays: z.number().int(),
  /** The last day. Null until it is paid. */
  endsOn: daySchema.nullable(),
  payBy: at.nullable(),
  totalPaise: paise,
  duePaise: paise,
  canPayOnline: z.boolean(),
  canCancel: z.boolean(),
  /** What ending it now gives back, to the customer's balance. */
  cancelRefundPaise: paise,
  refundPaise: paise,
  cancelReason: z.string(),
  entries: z.array(packEntrySchema),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: at,
})
export type PackDto = z.infer<typeof packSchema>
export const listPacksSchema = z.object({ status: z.enum(packStates).optional() })
