import type { templateStates } from '@contracts/_template'

type State = (typeof templateStates)[number]

export const templateFlow = {
  initial: 'placed',
  transitions: {
    placed: ['accepted', 'cancelled'],
    accepted: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  },
} as const satisfies { initial: State; transitions: Record<State, readonly State[]> }
