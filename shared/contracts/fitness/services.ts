import { z } from 'zod'
import { paiseSchema } from '../orders'
import { locationSchema, phoneSchema } from '../accounts'
import { daySchema, slotKinds, type SessionKind, type VenueType } from './index'

/**
 * Contracts for the 16 services of Fitness (M07, release 3): which ones a venue offers, the dashboard that follows from
 * them, packages, batches, staff, offline sales, coupons and progress. Money is whole paise.
 */

const text = (max: number) => z.string().trim().max(max)
const price = paiseSchema.max(10_000_000, 'This price is too high.')

/* ---------- The services ---------- */

export const serviceIds = [
  'gym_membership', 'personal_training', 'yoga', 'zumba', 'pilates', 'meditation', 'fitness_coaching', 'weight_management', 'swimming', 'sports_coaching',
  'dance_fitness', 'martial_arts', 'group_fitness', 'home_training', 'fitness_assessment', 'sports_facility',
] as const
export type ServiceId = (typeof serviceIds)[number]
export const serviceNames: Record<ServiceId, string> = {
  gym_membership: 'Gym Membership', personal_training: 'Personal Training', yoga: 'Yoga Classes', zumba: 'Zumba Classes', pilates: 'Pilates', meditation: 'Meditation',
  fitness_coaching: 'Fitness Coaching', weight_management: 'Weight Management Coaching', swimming: 'Swimming Classes', sports_coaching: 'Sports Coaching',
  dance_fitness: 'Dance Fitness', martial_arts: 'Martial Arts', group_fitness: 'Group Fitness', home_training: 'Home Fitness Training',
  fitness_assessment: 'Fitness Assessment', sports_facility: 'Sports Facility Booking',
}

/** What the customer reserves. */
export type ServiceGroup = 'membership' | 'classes' | 'appointments' | 'courts'
/** The kinds of class or hour that belong to a service. */
export const serviceKinds: Record<ServiceId, readonly SessionKind[]> = {
  gym_membership: ['gym_slot'], personal_training: ['training'], yoga: ['yoga'], zumba: ['zumba'], pilates: ['pilates'], meditation: ['meditation'],
  fitness_coaching: ['coaching'], weight_management: ['weight'], swimming: ['swimming'], sports_coaching: ['cricket', 'football', 'badminton'],
  dance_fitness: ['dance'], martial_arts: ['martial_arts'], group_fitness: ['aerobics', 'crossfit'], home_training: ['home'],
  fitness_assessment: ['assessment'], sports_facility: ['court'],
}
export const groupOf = (service: ServiceId): ServiceGroup => {
  if (service === 'gym_membership') return 'membership'
  if (service === 'sports_facility') return 'courts'
  return (slotKinds as readonly string[]).includes(serviceKinds[service][0]!) ? 'appointments' : 'classes'
}
export const serviceOf = (kind: string) => serviceIds.find((id) => (serviceKinds[id] as readonly string[]).includes(kind))
export const appointmentServices = serviceIds.filter((id) => groupOf(id) === 'appointments')
/** What a trainer must be able to do for a service. Every trainer gives personal training. */
export const skillFor: Partial<Record<ServiceId, string>> = {
  fitness_coaching: 'Fitness coaching', weight_management: 'Weight management', home_training: 'Home training', fitness_assessment: 'Assessment',
}
export const classServices = serviceIds.filter((id) => groupOf(id) === 'classes')

/** Only a suggestion: every business can choose every service. */
export const suggestedServices: Record<VenueType, readonly ServiceId[]> = {
  gym: ['gym_membership', 'personal_training', 'group_fitness', 'fitness_assessment'], yoga: ['yoga', 'meditation'], dance: ['zumba', 'dance_fitness'],
  studio: ['pilates', 'yoga', 'group_fitness'], trainer: ['personal_training', 'fitness_coaching', 'weight_management', 'home_training', 'fitness_assessment'],
  sports: ['sports_facility', 'sports_coaching'], pool: ['swimming'],
}

/* ---------- The dashboard that follows ---------- */

export const tabIds = ['home', 'classes', 'calendar', 'door', 'sessions', 'members', 'clients', 'bookings', 'more'] as const
export type TabId = (typeof tabIds)[number]
export const cardIds = [
  'revenue', 'members', 'attendance', 'classes', 'appointments', 'home_visits', 'courts', 'expiring', 'requests', 'due',
] as const
export type CardId = (typeof cardIds)[number]
export const cardNames: Record<CardId, string> = {
  revenue: "Today's revenue", members: 'Active memberships', attendance: "Today's attendance", classes: 'Upcoming classes', appointments: 'Training appointments',
  home_visits: 'Home training requests', courts: 'Court bookings', expiring: 'Expiring memberships', requests: 'Waiting for your answer', due: 'Pending payout',
}
export const actionIds = ['scan', 'add_member', 'offline_sale', 'new_class', 'new_batch', 'new_offer', 'block_slot'] as const
export type ActionId = (typeof actionIds)[number]
export const menuIds = [
  'plans', 'day-passes', 'batches', 'offers', 'resources', 'progress', 'offline', 'coupons', 'staff', 'earnings', 'reports', 'reviews', 'closures', 'details', 'services',
] as const
export type MenuId = (typeof menuIds)[number]

export const roles = ['owner', 'manager', 'receptionist', 'trainer', 'accountant'] as const
export type Role = (typeof roles)[number]
export const roleNames: Record<Role, string> = { owner: 'Owner', manager: 'Manager', receptionist: 'Reception', trainer: 'Trainer', accountant: 'Accountant' }
/** Checked on the server for every request. The apps only hide what would be refused. */
export const permissions = ['view', 'desk', 'sell', 'schedule', 'coach', 'money', 'manage', 'own'] as const
export type Permission = (typeof permissions)[number]
const allowed: Record<Role, readonly Permission[]> = {
  owner: permissions, manager: ['view', 'desk', 'sell', 'schedule', 'manage'], receptionist: ['view', 'desk', 'sell'], trainer: ['view', 'desk', 'coach'], accountant: ['view', 'money'],
}
export const can = (role: Role, permission: Permission) => allowed[role].includes(permission)

const has = (groups: ReadonlySet<ServiceGroup>, ...wanted: ServiceGroup[]) => wanted.some((one) => groups.has(one))

export type Dashboard = { tabs: TabId[]; cards: CardId[]; actions: ActionId[]; menu: MenuId[] }

/**
 * One dashboard for whatever a venue offers. Two services never bring the same thing twice, and what the role may not do
 * is left out. `order` is what the owner put first. Requests that wait for an answer always stay.
 */
export function dashboardFor(services: readonly ServiceId[], role: Role = 'owner', order: readonly string[] = []): Dashboard {
  const groups = new Set(services.map(groupOf))
  const isCoach = groups.size === 1 && groups.has('appointments')
  const onlyClasses = has(groups, 'classes') && !has(groups, 'appointments', 'courts')
  const tabs: TabId[] = ['home', onlyClasses ? 'classes' : 'calendar', isCoach ? 'sessions' : 'door', groups.has('membership') ? 'members' : isCoach ? 'clients' : 'bookings', 'more']

  const cards: [CardId, boolean][] = [
    ['revenue', can(role, 'money')], ['requests', has(groups, 'appointments')], ['members', groups.has('membership')], ['attendance', !isCoach], ['classes', groups.has('classes')],
    ['appointments', has(groups, 'appointments')], ['home_visits', services.includes('home_training')], ['courts', groups.has('courts')], ['expiring', groups.has('membership')], ['due', can(role, 'money')],
  ]
  const actions: [ActionId, boolean][] = [
    ['scan', can(role, 'desk')], ['add_member', groups.has('membership') && can(role, 'sell')], ['offline_sale', services.length > 0 && can(role, 'sell')],
    ['new_class', groups.has('classes') && can(role, 'schedule')], ['new_batch', groups.has('classes') && can(role, 'schedule')],
    ['new_offer', has(groups, 'classes', 'appointments') && can(role, 'manage')], ['block_slot', has(groups, 'courts', 'appointments') && can(role, 'schedule')],
  ]
  const menu: [MenuId, boolean][] = [
    // A studio sells memberships for its classes too.
    ['plans', has(groups, 'membership', 'classes') && can(role, 'manage')], ['day-passes', groups.has('membership') && can(role, 'desk')], ['batches', groups.has('classes') && can(role, 'desk')],
    ['offers', has(groups, 'classes', 'appointments') && can(role, 'manage')], ['resources', services.length > 0 && can(role, 'schedule')], ['progress', has(groups, 'appointments') && (can(role, 'coach'))],
    ['offline', services.length > 0 && (can(role, 'sell') || can(role, 'money'))], ['coupons', can(role, 'manage')], ['staff', can(role, 'manage')], ['earnings', can(role, 'money')], ['reports', can(role, 'money')],
    ['reviews', true], ['closures', can(role, 'manage')], ['details', can(role, 'own')], ['services', can(role, 'own')],
  ]
  const kept = <T>(list: [T, boolean][]) => list.filter(([, isShown]) => isShown).map(([id]) => id)
  const place = (id: CardId) => (order.includes(id) ? order.indexOf(id) : id === 'requests' ? -1 : order.length)
  const shown = kept(cards).filter((id) => !order.length || order.includes(id) || id === 'requests')
  return { tabs, cards: shown.sort((a, b) => place(a) - place(b)), actions: kept(actions), menu: kept(menu) }
}

export const workplaces = ['venue', 'home', 'both'] as const
export const setupInputSchema = z
  .object({
    services: z.array(z.enum(serviceIds)).min(1, 'Choose at least one service.'),
    workplace: z.enum(workplaces).default('venue'),
    travelKm: z.number().int().min(0).max(100, 'At most 100 km.').default(0),
    travelFeePaise: price.default(0),
    /** What stands on Home, in this order. Empty: everything, in the usual order. */
    cards: z.array(z.enum(cardIds)).max(cardIds.length).default([]),
  })
  .refine((s) => !s.services.includes('home_training') || s.workplace !== 'venue', { path: ['workplace'], message: 'Home training needs "At the customer\'s home" or both.' })
  .refine((s) => s.workplace === 'venue' || s.travelKm > 0, { path: ['travelKm'], message: 'Enter how far you travel.' })
export type SetupInput = z.infer<typeof setupInputSchema>

export const approvals = ['pending', 'approved', 'rejected'] as const
export const venueServiceSchema = z.object({
  service: z.enum(serviceIds),
  isOn: z.boolean(),
  approvalStatus: z.enum(approvals),
  rejectionReason: z.string(),
  commissionBps: z.number().int().nullable(),
  /** What is still missing before customers can see it. Empty when it is ready. */
  missing: z.string(),
})
export type VenueServiceDto = z.infer<typeof venueServiceSchema>
export const setupSchema = z.object({
  services: z.array(venueServiceSchema), workplace: z.enum(workplaces), travelKm: z.number().int(), travelFeePaise: z.number().int(), cards: z.array(z.enum(cardIds)), role: z.enum(roles),
})
export type SetupDto = z.infer<typeof setupSchema>

/* ---------- Packages ---------- */

export const offerInputSchema = z
  .object({
    service: z.enum(serviceIds),
    name: text(80).min(2, 'Enter the name.'),
    about: text(400).default(''),
    sessions: z.number().int().min(1, 'At least 1 session.').max(200),
    validDays: z.number().int().min(1, 'At least 1 day.').max(730),
    pricePaise: price,
    isTrial: z.boolean().default(false),
    needsAcceptance: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .refine((o) => ['classes', 'appointments'].includes(groupOf(o.service)), { path: ['service'], message: 'Sell this service as a plan or by the hour.' })
  .refine((o) => (o.isTrial ? o.sessions === 1 : o.pricePaise >= 100), { path: ['pricePaise'], message: 'Enter the price. A trial is one session and can be free.' })
export type OfferInput = z.infer<typeof offerInputSchema>
const placeName = z.object({ id: z.uuid(), name: z.string(), area: z.string(), city: z.string(), image: z.string() })
export const offerSchema = z.object({ ...offerInputSchema.shape, id: z.uuid(), venue: placeName, distanceKm: z.number().nullable() })
export type OfferDto = z.infer<typeof offerSchema>

export const packageStates = ['awaiting_payment', 'active', 'frozen', 'expired', 'cancelled'] as const
export const packageSchema = z.object({
  id: z.uuid(), status: z.enum(packageStates), venue: placeName, service: z.enum(serviceIds), name: z.string(),
  /** Set for a place in a batch. */
  batchId: z.uuid().nullable(),
  sessions: z.number().int(), used: z.number().int(), left: z.number().int(),
  startDay: daySchema, endDay: daySchema, totalPaise: z.number().int(), refundPaise: z.number().int(),
  paymentStatus: z.enum(['due', 'paid', 'offline', 'not_needed']), deadlineAt: z.iso.datetime().nullable(),
  canCancel: z.boolean(), cancelRefundPaise: z.number().int(),
  customer: z.object({ name: z.string(), phone: z.string() }), createdAt: z.iso.datetime(),
})
export type PackageDto = z.infer<typeof packageSchema>
const caution = z.literal(true, 'Please read the health note first.')
const couponCode = z.string().trim().toUpperCase().max(20).default('')
export const buyOfferSchema = z.object({ offerId: z.uuid(), coupon: couponCode, expectedTotalPaise: paiseSchema, cautionRead: caution })
export type BuyOffer = z.infer<typeof buyOfferSchema>

/* ---------- Batches ---------- */

export const MAX_BATCH_DATES = 150
export const batchInputSchema = z
  .object({
    name: text(80).min(2, 'Enter the name.'), category: z.string(), about: text(400).default(''), trainerName: text(80).min(2, 'Enter the name of the trainer.'),
    pricePaise: price.min(100, 'Enter the fee.'), capacity: z.number().int().min(1).max(500),
    fromDay: daySchema, toDay: daySchema, /** 0 is Sunday. */ days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day.').max(7),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 06:00.'), lengthMinutes: z.number().int().min(15).max(240),
    trainerId: z.uuid().nullable().default(null), spaceId: z.uuid().nullable().default(null),
  })
  .refine((b) => b.toDay >= b.fromDay, { path: ['toDay'], message: 'The last day is before the first day.' })
export type BatchInput = z.infer<typeof batchInputSchema>
export const batchSchema = z.object({
  id: z.uuid(), venue: placeName, name: z.string(), category: z.string(), about: z.string(), trainerName: z.string(), pricePaise: z.number().int(),
  capacity: z.number().int(), placesLeft: z.number().int(), status: z.enum(['open', 'cancelled']), startsAt: z.iso.datetime(), endsAt: z.iso.datetime(),
  dates: z.array(z.object({ sessionId: z.uuid(), startsAt: z.iso.datetime(), status: z.string() })), distanceKm: z.number().nullable(),
})
export type BatchDto = z.infer<typeof batchSchema>
export const enrolSchema = z.object({ batchId: z.uuid(), coupon: couponCode, expectedTotalPaise: paiseSchema, cautionRead: caution })
export type Enrol = z.infer<typeof enrolSchema>
export const batchRosterSchema = z.object({
  batch: batchSchema,
  students: z.array(z.object({ packageId: z.uuid(), name: z.string(), phone: z.string(), status: z.string(), attended: z.number().int(), missed: z.number().int(), marks: z.record(z.string(), z.boolean()) })),
})
export type BatchRoster = z.infer<typeof batchRosterSchema>
export const markSchema = z.object({ sessionId: z.uuid(), packageId: z.uuid(), isPresent: z.boolean() })

/* ---------- Appointments ---------- */

/** Where a trainer goes for a home visit. Only the venue that was booked reads it. */
export const homeSchema = z.object({ address: text(300).min(8, 'Enter the full address.'), location: locationSchema })
export const visitStepSchema = z.object({ step: z.enum(['journey', 'arrived', 'finish']), note: text(500).default('') })
export const visitAnswerSchema = z
  .object({ isFine: z.boolean(), problem: text(500).default('') })
  .refine((a) => a.isFine || a.problem.length >= 3, { path: ['problem'], message: 'Say what went wrong.' })
export const rescheduleSchema = z.object({ /** A class. */ sessionId: z.uuid().optional(), /** An hour of the same court or trainer. */ startsAt: z.iso.datetime().optional() })
  .refine((r) => Boolean(r.sessionId) !== Boolean(r.startsAt), { message: 'Choose the new time.' })

/* ---------- Staff ---------- */

export const staffInputSchema = z
  .object({ phone: phoneSchema, name: text(80).min(2, 'Enter the name.'), role: z.enum(['manager', 'receptionist', 'trainer', 'accountant']), resourceId: z.uuid().nullable().default(null) })
  .refine((s) => s.role !== 'trainer' || s.resourceId !== null, { path: ['resourceId'], message: 'Choose which of your trainers this is.' })
export type StaffInput = z.infer<typeof staffInputSchema>
export const staffSchema = z.object({ id: z.uuid(), phone: z.string(), name: z.string(), role: z.enum(roles), resourceId: z.uuid().nullable(), status: z.enum(['invited', 'active', 'removed']) })
export type StaffDto = z.infer<typeof staffSchema>
export const inviteSchema = z.object({ id: z.uuid(), venueName: z.string(), role: z.enum(roles) })

/* ---------- Offline sales ---------- */

export const offlineSaleInputSchema = z
  .object({
    phone: phoneSchema, name: text(80).min(2, 'Enter the name of the customer.'), method: z.enum(['cash', 'upi']), note: text(200).default(''),
    /** Exactly one of them. */
    planId: z.uuid().optional(), offerId: z.uuid().optional(), batchId: z.uuid().optional(), sessionId: z.uuid().optional(),
    slot: z.object({ resourceId: z.uuid(), startsAt: z.iso.datetime() }).optional(), startDay: daySchema.optional(),
    expectedTotalPaise: paiseSchema,
  })
  .refine((s) => [s.planId, s.offerId, s.batchId, s.sessionId, s.slot].filter(Boolean).length === 1, { message: 'Choose what was sold.' })
export type OfflineSaleInput = z.infer<typeof offlineSaleInputSchema>
export const offlineSaleSchema = z.object({
  orderId: z.uuid(), what: z.string(), customerName: z.string(), method: z.enum(['cash', 'upi']), amountPaise: z.number().int(), note: z.string(), createdAt: z.iso.datetime(),
})
export type OfflineSaleDto = z.infer<typeof offlineSaleSchema>

/* ---------- Coupons ---------- */

export const couponInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/, 'Use 4 to 20 letters and digits.'), percentBps: z.number().int().min(0).max(10_000).default(0), amountPaise: price.default(0),
    minimumPaise: price.default(0), fromDay: daySchema, toDay: daySchema, maxUses: z.number().int().min(1).max(1_000_000).default(100), isActive: z.boolean().default(true),
  })
  .refine((c) => c.percentBps > 0 || c.amountPaise > 0, { path: ['amountPaise'], message: 'Enter a percentage or an amount.' })
  .refine((c) => c.toDay >= c.fromDay, { path: ['toDay'], message: 'The last day is before the first day.' })
export type CouponInput = z.infer<typeof couponInputSchema>
export const couponSchema = z.object({ ...couponInputSchema.shape, code: z.string(), id: z.uuid(), used: z.number().int(), isOurs: z.boolean() })
export type CouponDto = z.infer<typeof couponSchema>
export const couponQuoteSchema = z.object({ discountPaise: z.number().int(), totalPaise: z.number().int() })
export const askCouponSchema = z.object({ code: couponCode, venueId: z.uuid(), pricePaise: z.coerce.number().int().min(0) })

/* ---------- Progress ---------- */

export const goals = ['Weight loss', 'Weight gain', 'Muscle gain', 'Strength', 'Flexibility', 'General fitness', 'Sports performance'] as const
export const activityLevels = ['', 'Low', 'Moderate', 'High'] as const
export const experiences = ['', 'New', 'Some', 'Experienced'] as const
export const profileSchema = z.object({
  heightCm: z.number().int().min(80, 'Enter the height in cm.').max(250).nullable(), targetGrams: z.number().int().min(20_000).max(400_000).nullable(),
  goals: z.array(z.enum(goals)).max(goals.length), activityLevel: z.enum(activityLevels), experience: z.enum(experiences),
})
export type FitnessProfileDto = z.infer<typeof profileSchema>
export const measurementInputSchema = z
  .object({
    day: daySchema, weightGrams: z.number().int().min(20_000, 'Enter the weight in kg.').max(400_000).nullable().default(null), waistMm: z.number().int().min(300).max(3000).nullable().default(null),
    bodyFatBps: z.number().int().min(100).max(7000).nullable().default(null), report: text(2000).default(''),
  })
  .refine((m) => m.weightGrams !== null || m.waistMm !== null || m.bodyFatBps !== null || m.report !== '', { message: 'Enter at least one value.' })
export type MeasurementInput = z.infer<typeof measurementInputSchema>
export const measurementSchema = z.object({ ...measurementInputSchema.shape, id: z.uuid(), by: z.string() })
export const progressSchema = z.object({
  profile: profileSchema, measurements: z.array(measurementSchema),
  /** Venues the customer shares with, and those that could be. */
  shares: z.array(z.object({ venueId: z.uuid(), name: z.string(), isShared: z.boolean() })),
  /** Visits of each month, "2026-12", the newest last. */
  visits: z.array(z.object({ month: z.string(), count: z.number().int() })), sessionsDone: z.number().int(),
})
export type ProgressDto = z.infer<typeof progressSchema>
export const clientSchema = z.object({ customerId: z.uuid(), name: z.string(), phone: z.string(), sessionsDone: z.number().int(), sessionsLeft: z.number().int(), nextAt: z.iso.datetime().nullable(), isShared: z.boolean() })
export type ClientDto = z.infer<typeof clientSchema>

/* ---------- Figures ---------- */

export const boardSchema = z.object({
  revenuePaise: z.number().int(), offlinePaise: z.number().int(), members: z.number().int(), attendance: z.number().int(), classes: z.number().int(), appointments: z.number().int(),
  homeVisits: z.number().int(), courts: z.number().int(), expiring: z.number().int(), requests: z.number().int(), duePaise: z.number().int(),
})
export type BoardDto = z.infer<typeof boardSchema>
export const reportSchema = z.object({
  onlinePaise: z.number().int(), offlinePaise: z.number().int(), refundPaise: z.number().int(), bookings: z.number().int(), cancelled: z.number().int(), noShows: z.number().int(),
  visits: z.number().int(), newMembers: z.number().int(), renewals: z.number().int(), /** Hundredths of a percent of all places. */ occupancyBps: z.number().int(),
  days: z.array(z.object({ day: daySchema, onlinePaise: z.number().int(), offlinePaise: z.number().int(), visits: z.number().int() })),
  services: z.array(z.object({ service: z.string(), bookings: z.number().int(), paise: z.number().int() })),
})
export type ReportDto = z.infer<typeof reportSchema>
export const invoiceSchema = z.object({
  number: z.string(), what: z.string(), venueName: z.string(), venueAddress: z.string(), customerName: z.string(), paidOn: z.iso.datetime(), pricePaise: z.number().int(), discountPaise: z.number().int(),
  totalPaise: z.number().int(), refundPaise: z.number().int(), method: z.string(),
})
export type InvoiceDto = z.infer<typeof invoiceSchema>

/* ---------- Admin ---------- */

export const adminServiceSchema = z.object({ ...venueServiceSchema.shape, venue: z.object({ id: z.uuid(), name: z.string(), ownerName: z.string(), phone: z.string(), city: z.string() }) })
export type AdminServiceDto = z.infer<typeof adminServiceSchema>
/** Everything the admin saw waiting at one venue, approved in one go. One that was asked for since is not in it. */
export const approveServicesSchema = z.object({ services: z.array(z.enum(serviceIds)).min(1, 'Choose at least one service.') })
/** The switch of one service in "Manage services". */
export const flipServiceSchema = z.object({ isOn: z.boolean() })
export const answerServiceSchema = z.object({ isApproved: z.boolean(), reason: text(300).default('') })
  .refine((a) => a.isApproved || a.reason.length >= 3, { path: ['reason'], message: 'Tell the owner why.' })
export const serviceCommissionSchema = z.object({ commissionBps: z.number().int().min(0).max(10_000).nullable() })
