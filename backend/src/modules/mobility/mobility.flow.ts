import type { RideState } from '@contracts/mobility'

export const mobilityFlow = {
  initial: 'scheduled',
  transitions: {
    scheduled: ['searching', 'cancelled'],
    searching: ['accepted', 'cancelled'],
    // Back to searching: the driver cancelled, so another driver is looked for.
    accepted: ['arriving', 'started', 'searching', 'cancelled'],
    arriving: ['started', 'searching', 'cancelled'],
    // Only an admin may cancel from here. The service checks that.
    started: ['arrived', 'completed', 'cancelled'],
    arrived: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  },
} as const satisfies { initial: RideState; transitions: Record<RideState, readonly RideState[]> }
