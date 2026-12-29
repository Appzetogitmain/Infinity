/**
 * "Paid" is not a status of its own here: the payment is saved together with other work by core/payments, so it is the
 * field `paidAt` of the purchase order. The apps show an accepted order that is paid as "paid" (`shownState`).
 */
export const b2bFlow = {
  initial: 'placed',
  transitions: {
    placed: ['accepted', 'rejected', 'cancelled'],
    accepted: ['dispatched', 'cancelled'],
    dispatched: ['delivered', 'cancelled'],
    delivered: [],
    rejected: [],
    cancelled: [],
  },
} as const

/** The supplier agreed to the price already, so an order from a quotation starts accepted. */
export const quotedFlow = { ...b2bFlow, initial: 'accepted' } as const
