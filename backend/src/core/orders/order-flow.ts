import { ApiError } from '../../utils/ApiError'

/** Allowed status changes. An empty list means the status is final. */
export type OrderFlow = {
  initial: string
  transitions: Readonly<Record<string, readonly string[]>>
}

/** Checks a flow when the server starts, so mistakes are found immediately. */
export function defineOrderFlow<const T extends OrderFlow>(flow: T): T {
  const states = new Set(Object.keys(flow.transitions))
  const unknown = [flow.initial, ...Object.values(flow.transitions).flat()].filter((s) => !states.has(s))
  if (unknown.length) throw new Error(`Order flow uses unknown states: ${unknown.join(', ')}`)
  return flow
}

export function assertTransition(flow: OrderFlow, from: string, to: string) {
  const allowed = Object.hasOwn(flow.transitions, from) ? flow.transitions[from] : undefined
  if (!allowed?.includes(to)) {
    throw ApiError.conflict(`An order cannot move from "${from}" to "${to}".`, 'INVALID_TRANSITION')
  }
}
