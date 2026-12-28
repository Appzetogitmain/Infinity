import { describe, expect, it } from 'vitest'
import { bookingStates, walkStates } from '@contracts/pet-care'
import { assertTransition, defineOrderFlow } from '@/core/orders/order-flow'
import { bookingFlow, isLive, nextBookingStates, nextWalkStates, payableBooking, payableWalk, walkFlow } from '../pet-care.flow'

const walkThrough = (flow: Parameters<typeof assertTransition>[0], states: string[]) =>
  states.slice(1).forEach((to, i) => assertTransition(flow, states[i]!, to))

describe('flows', () => {
  it('know every status of the contracts', () => {
    expect(Object.keys(defineOrderFlow(bookingFlow).transitions).sort()).toEqual([...bookingStates].sort())
    expect(Object.keys(defineOrderFlow(walkFlow).transitions).sort()).toEqual([...walkStates].sort())
  })
  it('allow the normal paths', () => {
    walkThrough(bookingFlow, ['requested', 'confirmed', 'checked_in', 'in_service', 'completed'])
    walkThrough(walkFlow, ['requested', 'assigned', 'pet_received', 'in_progress', 'incident', 'in_progress', 'returned'])
    walkThrough(walkFlow, ['requested', 'assigned', 'requested', 'unfilled'])
  })
  it('refuse to skip the check-in, and to cancel a started service or walk', () => {
    expect(() => assertTransition(bookingFlow, 'confirmed', 'in_service')).toThrow()
    expect(() => assertTransition(bookingFlow, 'in_service', 'cancelled')).toThrow()
    expect(() => assertTransition(walkFlow, 'in_progress', 'cancelled')).toThrow()
    expect(() => assertTransition(walkFlow, 'returned', 'in_progress')).toThrow()
  })
})

describe('who may do what', () => {
  it('lets a customer only cancel', () => {
    expect(nextBookingStates('customer', 'requested')).toEqual(['cancelled'])
    expect(nextBookingStates('customer', 'in_service')).toEqual([])
    expect(nextWalkStates('customer', 'assigned')).toEqual(['cancelled'])
    expect(nextWalkStates('customer', 'in_progress')).toEqual([])
  })
  it('lets the system end what nobody answered or wrote down', () => {
    expect(nextBookingStates('system', 'requested')).toEqual(['declined', 'cancelled'])
    expect(nextBookingStates('system', 'confirmed')).toEqual(['cancelled'])
    expect(nextBookingStates('system', 'in_service')).toEqual(['completed'])
    expect(nextWalkStates('system', 'requested')).toEqual(['unfilled'])
    expect(nextWalkStates('system', 'assigned')).toEqual([])
  })
  it('lets our team end an incident', () => {
    expect(nextWalkStates('admin', 'incident')).toEqual(['in_progress', 'returned'])
  })
})

it('opens payment only after a partner took the work', () => {
  expect(payableBooking).not.toContain('requested')
  expect(payableWalk).not.toContain('requested')
  expect([...payableBooking, ...payableWalk]).not.toContain('cancelled')
})

it('shows the place of the walker only during the walk', () => {
  expect(walkStates.filter(isLive)).toEqual(['in_progress', 'incident'])
})
