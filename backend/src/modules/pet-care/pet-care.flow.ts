import type { BookingState, WalkState } from '@contracts/pet-care'
import type { PackState } from '@contracts/pet-care/packs'
import type { ShopOrderState } from '@contracts/pet-care/shop'
import type { StayState } from '@contracts/pet-care/stays'

type Flow<S extends string> = { initial: S; transitions: Record<S, readonly S[]> }

/** Who is asking. The partner is the clinic, groomer or walker. The system acts when a time limit passes. */
export type Actor = 'customer' | 'partner' | 'admin' | 'system'

/** The pet service flow of the PRD: clinic visits and grooming. */
export const bookingFlow = {
  initial: 'requested',
  transitions: {
    requested: ['confirmed', 'declined', 'cancelled'],
    confirmed: ['checked_in', 'no_show', 'cancelled'],
    checked_in: ['in_service', 'refused', 'cancelled'],
    // Care that is stopped halfway is completed, with a discount on the bill.
    in_service: ['completed'],
    completed: [],
    declined: [],
    refused: [],
    no_show: [],
    cancelled: [],
  },
} as const satisfies Flow<BookingState>

/** The walk and trip flow of the PRD: dog walks and pet transport. */
export const walkFlow = {
  initial: 'requested',
  transitions: {
    requested: ['assigned', 'unfilled', 'cancelled'],
    // Back to "requested" when the walker gives it back.
    assigned: ['pet_received', 'requested', 'cancelled'],
    pet_received: ['in_progress'],
    in_progress: ['returned', 'incident'],
    incident: ['in_progress', 'returned'],
    returned: [],
    unfilled: [],
    cancelled: [],
  },
} as const satisfies Flow<WalkState>

/** The pet stay flow of the PRD. */
export const stayFlow = {
  initial: 'requested',
  transitions: {
    requested: ['accepted', 'declined', 'cancelled'],
    // Confirmed by the first payment.
    accepted: ['confirmed', 'cancelled'],
    confirmed: ['checked_in', 'cancelled'],
    checked_in: ['in_care'],
    in_care: ['ready_for_pickup', 'emergency'],
    emergency: ['in_care', 'ready_for_pickup'],
    // The owner confirms that the pet is back.
    ready_for_pickup: ['completed'],
    completed: [],
    declined: [],
    cancelled: [],
  },
} as const satisfies Flow<StayState>

/** A pack of days or lessons. The PRD has no flow for it; this one was decided on 2026-12-28. */
export const packFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['active', 'cancelled'],
    active: ['finished', 'cancelled', 'expired'],
    finished: [],
    cancelled: [],
    expired: [],
  },
} as const satisfies Flow<PackState>

/** The pet product flow of the PRD: food and accessories. */
export const productFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['placed', 'cancelled'],
    placed: ['packed', 'rejected', 'cancelled'],
    packed: ['shipped', 'cancelled'],
    // "returned" when it could not be delivered.
    shipped: ['delivered', 'returned'],
    delivered: ['return_requested', 'completed'],
    // "completed" when the return was refused, or the other size was sent.
    return_requested: ['returned', 'completed'],
    returned: [],
    completed: [],
    rejected: [],
    cancelled: [],
  },
} as const satisfies Flow<ShopOrderState>

const bookingMoves: Record<Actor, readonly BookingState[]> = {
  customer: ['cancelled'],
  partner: ['confirmed', 'declined', 'checked_in', 'in_service', 'completed', 'refused', 'no_show', 'cancelled'],
  // Someone who began and never finished it holds the money of the owner for ever, so our team or the time limit ends it.
  admin: ['cancelled', 'completed'],
  system: ['declined', 'cancelled', 'completed'],
}
const walkMoves: Record<Actor, readonly WalkState[]> = {
  customer: ['cancelled'],
  partner: ['assigned', 'requested', 'pet_received', 'in_progress', 'incident', 'returned', 'cancelled'],
  admin: ['incident', 'in_progress', 'returned', 'cancelled'],
  system: ['unfilled'],
}

const stayMoves: Record<Actor, readonly StayState[]> = {
  customer: ['cancelled', 'completed'],
  partner: ['accepted', 'declined', 'cancelled', 'checked_in', 'in_care', 'emergency', 'ready_for_pickup'],
  admin: ['cancelled', 'in_care', 'ready_for_pickup', 'completed'],
  system: ['confirmed', 'declined', 'cancelled', 'completed'],
}

const packMoves: Record<Actor, readonly PackState[]> = {
  customer: ['cancelled'],
  partner: ['cancelled'],
  admin: ['cancelled'],
  system: ['active', 'finished', 'expired', 'cancelled'],
}

const productMoves: Record<Actor, readonly ShopOrderState[]> = {
  customer: ['cancelled', 'return_requested'],
  partner: ['packed', 'shipped', 'delivered', 'rejected', 'cancelled', 'returned', 'completed'],
  admin: ['cancelled', 'returned', 'completed'],
  system: ['placed', 'cancelled', 'rejected', 'completed'],
}

export const nextProductStates = (actor: Actor, from: ShopOrderState): ShopOrderState[] =>
  (productFlow.transitions[from] as readonly ShopOrderState[]).filter((to) => productMoves[actor].includes(to))

export const nextBookingStates = (actor: Actor, from: BookingState): BookingState[] =>
  bookingFlow.transitions[from].filter((to) => bookingMoves[actor].includes(to))
export const nextWalkStates = (actor: Actor, from: WalkState): WalkState[] =>
  walkFlow.transitions[from].filter((to) => walkMoves[actor].includes(to))

export const nextStayStates = (actor: Actor, from: StayState): StayState[] =>
  stayFlow.transitions[from].filter((to) => stayMoves[actor].includes(to))

export const nextPackStates = (actor: Actor, from: PackState): PackState[] =>
  packFlow.transitions[from].filter((to) => packMoves[actor].includes(to))

/** The pet is with the partner. */
export const inCare: readonly StayState[] = ['checked_in', 'in_care', 'emergency', 'ready_for_pickup']
/** The stay takes a place in its space. */
export const holdsSpace: readonly StayState[] = ['requested', 'accepted', 'confirmed', ...inCare]
/** Online payment opens when the partner has accepted. */
export const payableStay: readonly StayState[] = ['accepted', 'confirmed', ...inCare, 'completed']

/** The booking takes one of the provider's places at its time. */
export const holdsSlot: readonly BookingState[] = ['requested', 'confirmed', 'checked_in', 'in_service']

/** Online payment opens when a partner has taken the work. */
export const payableBooking: readonly BookingState[] = ['confirmed', 'checked_in', 'in_service', 'completed']
export const payableWalk: readonly WalkState[] = ['assigned', 'pet_received', 'in_progress', 'incident', 'returned']

/** Only now may the owner see where the walker is. */
export const isLive = (state: WalkState) => state === 'in_progress' || state === 'incident'
