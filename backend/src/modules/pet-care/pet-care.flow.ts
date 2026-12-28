import type { BookingState, WalkState } from '@contracts/pet-care'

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

/** The walk and trip flow of the PRD. */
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

const bookingMoves: Record<Actor, readonly BookingState[]> = {
  customer: ['cancelled'],
  partner: ['confirmed', 'declined', 'checked_in', 'in_service', 'completed', 'refused', 'no_show', 'cancelled'],
  admin: ['cancelled'],
  system: ['declined'],
}
const walkMoves: Record<Actor, readonly WalkState[]> = {
  customer: ['cancelled'],
  partner: ['assigned', 'requested', 'pet_received', 'in_progress', 'incident', 'returned', 'cancelled'],
  admin: ['incident', 'in_progress', 'returned', 'cancelled'],
  system: ['unfilled'],
}

export const nextBookingStates = (actor: Actor, from: BookingState): BookingState[] =>
  bookingFlow.transitions[from].filter((to) => bookingMoves[actor].includes(to))
export const nextWalkStates = (actor: Actor, from: WalkState): WalkState[] =>
  walkFlow.transitions[from].filter((to) => walkMoves[actor].includes(to))

/** The booking takes one of the provider's places at its time. */
export const holdsSlot: readonly BookingState[] = ['requested', 'confirmed', 'checked_in', 'in_service']

/** Online payment opens when a partner has taken the work. */
export const payableBooking: readonly BookingState[] = ['confirmed', 'checked_in', 'in_service', 'completed']
export const payableWalk: readonly WalkState[] = ['assigned', 'pet_received', 'in_progress', 'incident', 'returned']

/** Only now may the owner see where the walker is. */
export const isLive = (state: WalkState) => state === 'in_progress' || state === 'incident'
