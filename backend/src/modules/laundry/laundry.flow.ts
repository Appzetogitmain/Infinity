import type { LaundryState } from '@contracts/laundry/states'

/**
 * One flow for things that are collected and for visits at home, after the SOP "Laundry & Lifestyle" of 2026-12-29.
 * Where each bag is, and who has it, is kept apart from this: cancelling an order never says that a bag came back.
 */
export const laundryFlow = {
  initial: 'pending',
  transitions: {
    pending: ['accepted', 'declined', 'expired', 'cancelled'],
    // Collected by a rider, brought to the counter, or a professional is at the door.
    accepted: ['collected', 'received', 'arrived', 'cancelled'],
    arrived: ['awaiting_approval', 'cancelled'],
    collected: ['received', 'return_requested'],
    received: ['awaiting_approval', 'return_requested'],
    // Back to `received` or `arrived` when the customer asks to check the quote again.
    awaiting_approval: ['confirmed', 'received', 'arrived', 'return_requested', 'cancelled'],
    confirmed: ['processing', 'return_requested', 'cancelled'],
    processing: ['quality_check', 'completed', 'return_requested'],
    quality_check: ['ready', 'processing'],
    ready: ['out_for_delivery', 'delivered'],
    // `ready`: nobody was there. `processing`: a part was handed over, and the rest is still being worked on.
    out_for_delivery: ['delivered', 'ready', 'processing'],
    delivered: ['completed'],
    return_requested: ['returning', 'returned'],
    returning: ['returned', 'return_requested'],
    completed: [],
    returned: [],
    declined: [],
    expired: [],
    cancelled: [],
  },
} as const satisfies { initial: LaundryState; transitions: Record<LaundryState, readonly LaundryState[]> }
