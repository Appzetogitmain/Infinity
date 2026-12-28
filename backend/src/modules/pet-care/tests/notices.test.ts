import { describe, expect, it, vi } from 'vitest'
import { bookingFlow, packFlow, productFlow, stayFlow, walkFlow, type Actor } from '../pet-care.flow'
import { stepNotice, stepWords, type Words } from '../notices'
import { lastBody, told } from './told'

vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined) }))

const flows = { booking: bookingFlow, farm: bookingFlow, shoot: bookingFlow, walk: walkFlow, trip: walkFlow, stay: stayFlow, sitting: stayFlow, pack: packFlow, shop: productFlow }
const id = crypto.randomUUID()
const customerId = crypto.randomUUID()

describe('the message of a step', () => {
  it.each(Object.keys(flows) as (keyof typeof flows)[])('exists for every end of a %s that the customer did not choose', (kind) => {
    const { transitions } = flows[kind] as { transitions: Record<string, readonly string[]> }
    const words = stepWords[kind] as (step: { from: string; to: string; actor: Actor; isRefunded?: boolean }) => Words
    for (const [from, next] of Object.entries(transitions)) {
      for (const to of next) {
        const text = words({ from, to, actor: 'system', isRefunded: true })
        // Both come together with another message, or say nothing new.
        const isQuiet = (kind === 'shoot' && to === 'completed') || (kind === 'shop' && from === 'delivered' && to === 'completed')
        if (transitions[to]!.length === 0 && !isQuiet) expect([kind, from, to, text !== null]).toEqual([kind, from, to, true])
        if (['cancelled', 'declined', 'rejected', 'refused', 'no_show', 'unfilled'].includes(to)) expect(text![1]).toContain('refund')
      }
    }
  })

  it('is not sent to who did it, and not before it was saved', () => {
    const own = stepNotice('booking', { id, to: 'cancelled', actor: 'customer' })
    own.saved({ customerId, status: 'confirmed' })
    own.send()
    stepNotice('booking', { id, to: 'cancelled', actor: 'partner' }).send()
    expect(told()).toEqual([])
    const theirs = stepNotice('booking', { id, to: 'cancelled', actor: 'partner' })
    theirs.saved({ customerId, status: 'confirmed' })
    theirs.send()
    expect(told(id)).toEqual(['Your booking was cancelled'])
  })

  it('says the time in India', () => {
    const notice = stepNotice('walk', { id, to: 'assigned', actor: 'partner' })
    notice.saved({ customerId, status: 'requested' }, { at: new Date('2026-01-05T13:00:00Z') })
    notice.send()
    expect(lastBody()).toBe('5 Jan, 6:30 pm.')
  })
})
