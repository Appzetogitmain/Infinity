import { describe, expect, it } from 'vitest'
import { assertTransition, defineOrderFlow } from './order-flow'

const flow = defineOrderFlow({
  initial: 'placed',
  transitions: { placed: ['accepted', 'cancelled'], accepted: ['completed'], completed: [], cancelled: [] },
})

describe('order flow', () => {
  it('allows a listed change', () => {
    expect(() => assertTransition(flow, 'placed', 'accepted')).not.toThrow()
  })

  it.each([
    ['placed', 'completed'],
    ['completed', 'placed'],
    ['missing', 'placed'],
    ['constructor', 'placed'],
  ])('rejects %s to %s', (from, to) => {
    expect(() => assertTransition(flow, from, to)).toThrow('cannot move')
  })

  it('rejects a flow that mentions an unknown state', () => {
    expect(() => defineOrderFlow({ initial: 'placed', transitions: { placed: ['typo'] } })).toThrow('typo')
  })
})
