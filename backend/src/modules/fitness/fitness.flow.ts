import type { BookingState, MembershipState } from '@contracts/fitness'
import { defineOrderFlow } from '@/core/orders/order-flow'

type Moves<S extends string> = { initial: S; transitions: Record<S, readonly S[]> }

/** A place in a class, and a day pass. */
export const bookingFlow = {
  initial: 'awaiting_payment',
  transitions: {
    // An appointment the venue answers first.
    requested: ['awaiting_payment', 'confirmed', 'expired', 'cancelled'],
    awaiting_payment: ['confirmed', 'expired', 'cancelled'],
    // To "awaiting_payment" when a place opened and it still has to be paid.
    waitlisted: ['awaiting_payment', 'confirmed', 'expired', 'cancelled'],
    confirmed: ['checked_in', 'no_show', 'cancelled'],
    checked_in: ['completed'],
    completed: [],
    no_show: [],
    expired: [],
    cancelled: [],
  },
} as const satisfies Moves<BookingState>

export const membershipFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['active', 'cancelled'],
    active: ['frozen', 'expired', 'cancelled'],
    // Cancelled only by an admin.
    frozen: ['active', 'cancelled'],
    expired: [],
    cancelled: [],
  },
} as const satisfies Moves<MembershipState>

/** A sale that needs no payment here starts at once. Packages move the same way as memberships. */
export const startingMembership = (initial: 'awaiting_payment' | 'active') => defineOrderFlow({ ...membershipFlow, initial })

/** A free place needs no payment, and in a full class it starts on the waitlist. */
export const startingAt = (initial: 'requested' | 'awaiting_payment' | 'waitlisted' | 'confirmed') =>
  defineOrderFlow({ ...bookingFlow, initial })

/** The booking has, or is promised, a place in the class. Someone who waits has one only while it is offered. */
export const holdsPlace = (status: string, deadlineAt: Date | null) =>
  status === 'requested' || status === 'awaiting_payment' || status === 'confirmed' || (status === 'waitlisted' && deadlineAt !== null)
