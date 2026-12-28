import { z } from 'zod'
import { decisionSchema } from '../accounts'
import { bookingStates, incidentKinds, incidentStatuses, walkStates, type WalkMinutes } from './index'
import { approvalStatuses, documentSchema, ownedProviderSchema } from './partner'

/** Contracts for the Pet Care pages of the admin panel (M08). Money is whole paise; 1550 bps is 15.5%. */

const bps = z.number().int().min(0).max(10_000)
const paise = z.number().int().min(0).max(10_000_000)
const minutes = (max: number) => z.number().int().min(1).max(max)

/* ---------- Settings ---------- */

const walkPrice = z.object({ pricePaise: paise.default(0), extraPetPaise: paise.default(0) }).prefault({})
/** One price for each length in `walkMinutes`. */
const walkPrices = z.object({ 20: walkPrice, 30: walkPrice, 60: walkPrice } satisfies Record<WalkMinutes, typeof walkPrice>)

/** One saved value. A setting that was never saved has the default here, so a new one needs no migration. */
export const petCareSettingsSchema = z.object({
  /** For new providers. Each provider can have their own. */
  commissionBps: bps.default(0),
  /** A partner who does not answer by then declines. */
  replyMinutes: minutes(1440).default(30),
  /** A walk nobody took by then is unfilled. */
  walkSearchMinutes: minutes(1440).default(15),
  /** Cancelling earlier than this gives everything back. Later, the visit fee is kept. */
  freeCancelHours: z.number().int().min(0).max(168).default(6),
  bookAheadDays: z.number().int().min(1).max(365).default(30),
  /** By the length of the walk. A price of 0: this walk is not offered. */
  walkPrices: walkPrices.prefault({}),
  walkVisitFeePaise: paise.default(0),
  /** The route of a walk is deleted after this. */
  /** Cancelling a stay earlier than this gives everything back. Later, one night is kept. */
  stayFreeCancelDays: z.number().int().min(0).max(60).default(3),
  /** A partner answers a stay, and the owner then pays it, within this time. */
  stayReplyHours: z.number().int().min(1).max(72).default(12),
  stayPayHours: z.number().int().min(1).max(72).default(12),
  /** The daily update is due at the first hour. Our team sees it is missing at the second. */
  updateDueHour: z.number().int().min(6).max(23).default(18),
  updateAlarmHour: z.number().int().min(6).max(23).default(21),
  /** A pickup is late this long after closing time. */
  pickupGraceMinutes: z.number().int().min(0).max(600).default(60),
  keepRouteDays: z.number().int().min(1).max(365).default(30),
})
export type PetCareSettings = z.infer<typeof petCareSettingsSchema>

/* ---------- Providers ---------- */

export const listProvidersSchema = z.object({ status: z.enum(approvalStatuses).optional() })
export const adminProviderSchema = z.object({
  ...ownedProviderSchema.shape,
  documents: z.array(documentSchema),
  /** The registration of the vet ended, so customers do not see this provider. */
  isExpired: z.boolean(),
})
export type AdminProviderDto = z.infer<typeof adminProviderSchema>
/** `requestedAt` is what the admin looked at. The answer is refused when the partner has sent something new since. */
export const decideProviderSchema = z.intersection(decisionSchema, z.object({ requestedAt: z.iso.datetime() }))
export type DecideProvider = z.infer<typeof decideProviderSchema>
export const providerActiveSchema = z.object({ isActive: z.boolean() })
export const commissionSchema = z.object({ commissionBps: bps })

/* ---------- Bookings, walks and incidents ---------- */

export const listBookingsSchema = z.object({ status: z.enum(bookingStates).optional() })
export const listWalksSchema = z.object({ status: z.enum(walkStates).optional() })
/** `keepFee` false gives everything back, whatever the time. */
export const cancelForSchema = z.object({ reason: z.string().trim().min(3, 'Enter a reason.').max(300), keepFee: z.boolean().default(false) })
/** Our team ends a walk when the code cannot be used, such as after an accident. */
export const endWalkSchema = z.object({ note: z.string().trim().min(3, 'Write what happened.').max(500) })
export const hideReviewSchema = z.object({ isHidden: z.boolean() })
export const adminReviewSchema = z.object({
  orderId: z.uuid(), provider: z.string(), customerName: z.string(), rating: z.number().int(), comment: z.string(), isHidden: z.boolean(), createdAt: z.iso.datetime(),
})
export type AdminReviewDto = z.infer<typeof adminReviewSchema>

export const incidentSchema = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  subject: z.enum(['booking', 'walk', 'stay']),
  kind: z.enum(incidentKinds),
  status: z.enum(incidentStatuses),
  note: z.string(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  reportedBy: z.object({ role: z.enum(['customer', 'partner']), name: z.string(), phone: z.string() }),
  /** What our team did. */
  resolution: z.string(),
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
})
export type IncidentDto = z.infer<typeof incidentSchema>
export const listIncidentsSchema = z.object({ status: z.enum(incidentStatuses).optional() })
export const updateIncidentSchema = z
  .object({ status: z.enum(['working', 'closed']), resolution: z.string().trim().max(1000).default('') })
  .refine((v) => v.status !== 'closed' || v.resolution.length >= 3, { path: ['resolution'], message: 'Write what was done.' })
export type UpdateIncident = z.infer<typeof updateIncidentSchema>

/* ---------- Dashboard and money ---------- */

export const adminSummarySchema = z.object({
  /** Customers can see them. */
  providers: z.number().int(),
  waitingProviders: z.number().int(),
  /** Approved vets whose registration ended, or ends within 30 days. */
  endingRegistrations: z.number().int(),
  pets: z.number().int(),
  /** Planned for today, whatever their status. */
  bookingsToday: z.number().int(),
  walksToday: z.number().int(),
  /** Pets in boarding now, and those without today's update. */
  staying: z.number().int(),
  missingUpdates: z.number().int(),
  /** Not closed yet. */
  openIncidents: z.number().int(),
  /** All finished work, and what we keep of it. */
  soldPaise: z.number().int(),
  commissionPaise: z.number().int(),
})
export type AdminSummary = z.infer<typeof adminSummarySchema>

export const providerMoneySchema = z.object({
  provider: ownedProviderSchema.pick({ id: true, name: true, ownerName: true, phone: true, city: true }),
  soldPaise: z.number().int(),
  commissionPaise: z.number().int(),
  cashPaise: z.number().int(),
  paidPaise: z.number().int(),
  duePaise: z.number().int(),
})
export type ProviderMoney = z.infer<typeof providerMoneySchema>

/** Writes down a payment that was already made by bank or UPI. No money moves here. */
export const recordPayoutSchema = z.object({
  amountPaise: z.number().int().min(100, 'Enter an amount.').max(2_000_000_000),
  reference: z.string().trim().min(3, 'Enter the bank or UPI reference.').max(80),
  note: z.string().trim().max(200).default(''),
})
export type RecordPayout = z.infer<typeof recordPayoutSchema>
