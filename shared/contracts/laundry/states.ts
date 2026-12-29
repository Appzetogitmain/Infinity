/** The words for where an order, a journey and a quote are. */

export const laundryStates = [
  'pending', 'accepted', 'arrived', 'collected', 'received', 'awaiting_approval', 'confirmed', 'processing', 'quality_check', 'ready', 'out_for_delivery',
  'delivered', 'completed', 'return_requested', 'returning', 'returned', 'declined', 'expired', 'cancelled',
] as const
export type LaundryState = (typeof laundryStates)[number]

/** What the customer reads. */
export const stateNames: Record<LaundryState, string> = {
  pending: 'Waiting for the shop', accepted: 'Pickup scheduled', arrived: 'Professional at your door', collected: 'Collected', received: 'Being inspected',
  awaiting_approval: 'Your approval is needed', confirmed: 'Confirmed', processing: 'In progress', quality_check: 'Quality check', ready: 'Ready', out_for_delivery: 'Out for delivery',
  delivered: 'Delivered', completed: 'Completed', return_requested: 'Return requested', returning: 'On the way back', returned: 'Returned', declined: 'Declined by the shop',
  expired: 'No answer from the shop', cancelled: 'Cancelled',
}

const over: readonly LaundryState[] = ['completed', 'returned', 'declined', 'expired', 'cancelled']
export const isOver = (state: LaundryState) => over.includes(state)
/** Nothing was handed over yet, so the customer can still call it off. */
export const canCancel = (state: LaundryState) => state === 'pending' || state === 'accepted'
/** The shop or a rider has the things and no work was done, so they go back as they came. */
export const canAskBack = (state: LaundryState) => ['collected', 'received', 'awaiting_approval', 'confirmed'].includes(state)

/** One journey of a rider. Collection and return are two, and can have two riders. */
export const legs = ['pickup', 'return'] as const
export type Leg = (typeof legs)[number]
export const taskStates = ['open', 'assigned', 'arrived', 'carrying', 'done', 'failed', 'cancelled'] as const
export type TaskState = (typeof taskStates)[number]

export const quoteStates = ['sent', 'approved', 'superseded', 'rejected'] as const
export type QuoteState = (typeof quoteStates)[number]

/** Who has a bag. It changes only with a handover that both sides confirmed. */
export const holders = ['customer', 'rider', 'shop'] as const
export type Holder = (typeof holders)[number]
