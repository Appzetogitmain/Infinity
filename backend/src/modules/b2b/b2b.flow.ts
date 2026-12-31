/**
 * Orders of buyers and purchases of suppliers move in the same steps. "arrived" is what the sender says, "delivered"
 * is what the receiver confirms: then the supplier gets the money, or the stock.
 *
 * "Paid" is not a status of its own here: the payment is saved together with other work by core/payments, so it is the
 * field `paidAt` of the order. The apps show an accepted order that is paid as "paid" (`shownState`).
 */
export const b2bFlow = {
  initial: 'placed',
  transitions: {
    placed: ['accepted', 'rejected', 'cancelled'],
    accepted: ['packed', 'cancelled'],
    packed: ['dispatched', 'cancelled'],
    dispatched: ['arrived', 'delivered', 'cancelled'],
    arrived: ['delivered', 'problem', 'cancelled'],
    problem: ['arrived', 'delivered', 'cancelled'],
    delivered: [],
    rejected: [],
    cancelled: [],
  },
} as const

/** The supplier agreed to the price already, so an order from a quotation starts accepted. */
export const quotedFlow = { ...b2bFlow, initial: 'accepted' } as const

/** Time alone completes an order only while nobody complained, also when the complaint comes at the same moment. */
export const clockFlow = { initial: 'arrived', transitions: { arrived: ['delivered'], delivered: [] } } as const
