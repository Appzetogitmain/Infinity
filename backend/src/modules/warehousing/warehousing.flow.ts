import type { ContractState, InboundState, OrderState } from '@contracts/warehousing'
import { defineOrderFlow } from '@/core/orders/order-flow'

type Moves<S extends string> = { initial: S; transitions: Record<S, readonly S[]> }

/** The flows of the PRD, which the PM still has to approve. One move was added, the recount: see docs/modules/M09-warehousing.md. */
export const contractFlow = defineOrderFlow({
  initial: 'enquiry',
  transitions: {
    enquiry: ['quoted', 'declined'],
    quoted: ['active', 'declined'],
    active: ['notice_given', 'suspended'],
    suspended: ['active', 'notice_given'],
    notice_given: ['ended'],
    ended: [],
    declined: [],
  },
} as const satisfies Moves<ContractState>)

export const inboundFlow = defineOrderFlow({
  initial: 'planned',
  transitions: {
    planned: ['arrived', 'cancelled'],
    arrived: ['checking'],
    checking: ['difference_found', 'put_away'],
    // Back to "checking" when the seller asks for a recount.
    difference_found: ['put_away', 'rejected', 'checking'],
    put_away: ['closed'],
    closed: [],
    rejected: [],
    cancelled: [],
  },
} as const satisfies Moves<InboundState>)

export const orderFlow = defineOrderFlow({
  initial: 'received',
  transitions: {
    received: ['allocated', 'on_hold', 'cancelled'],
    on_hold: ['allocated', 'cancelled'],
    allocated: ['picking', 'on_hold', 'cancelled'],
    picking: ['packed', 'on_hold'],
    packed: ['dispatched', 'cancelled'],
    dispatched: ['delivered', 'returning'],
    delivered: ['returning'],
    returning: ['return_closed'],
    return_closed: [],
    cancelled: [],
  },
} as const satisfies Moves<OrderState>)
