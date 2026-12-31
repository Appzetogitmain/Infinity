import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { beautyLiveStates } from '@/core/dispatch/busy'
import { pushRequest } from '@/core/notifications/push'
import { deliveryStates } from '../sale.flow'
import { tellSalon, tellSalonOfOrder } from '../push'

vi.mock('@/config/database', () => ({ db: { beautyAppointment: { findUniqueOrThrow: vi.fn() }, beautySale: { findUniqueOrThrow: vi.fn() } } }))
vi.mock('@/core/notifications/push', () => ({ pushClosed: vi.fn(), pushRequest: vi.fn() }))

/** What the phone of the owner would get for a visit with this status. */
async function cardFor(status: string) {
  vi.mocked(db.beautyAppointment.findUniqueOrThrow).mockResolvedValue({
    number: 'B-1', salonId: 'salon-1', startAt: new Date('2027-01-05T05:30:00Z'),
    order: { status, totalPaise: 55_000n }, salon: { ownerId: 'owner-1' }, items: [{ name: 'Haircut', option: 'Short hair' }],
  } as never)
  await tellSalon('order-1')
  return vi.mocked(pushRequest).mock.lastCall![0]()
}

describe('the card on the phone of the salon', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks the owner to accept a new booking', async () => {
    const card = await cardFor('requested')
    expect(card).toMatchObject({ to: ['owner-1'], request: { key: 'order-1', title: 'New booking request', amountPaise: 55_000 } })
    expect(card!.request.line2).toBe('Haircut (Short hair)')
    expect(card!.request.accept).toEqual({ path: '/beauty/partner/salons/salon-1/visits/order-1/status', body: { to: 'confirmed' } })
  })
  it('also tells about a booking that the salon confirmed by itself, with nothing to accept', async () => {
    const card = await cardFor('confirmed')
    expect(card!.request).toMatchObject({ title: 'New booking confirmed', accept: { path: '' } })
  })
  it.each(['awaiting_payment', 'cancelled', 'declined', 'completed'])('stays quiet when the visit is %s', async (status) => {
    expect(await cardFor(status)).toBeNull()
  })
})

describe('the card for a product order', () => {
  const orderCard = async (kind: string, status: string) => {
    vi.mocked(db.beautySale.findUniqueOrThrow).mockResolvedValue({
      number: 'S-1', kind, address: null, order: { status, totalPaise: 52_000n }, salon: { ownerId: 'owner-1' },
      lines: [{ name: 'Beard oil', quantity: 1 }, { name: 'Hair wax', quantity: 2 }],
    } as never)
    await tellSalonOfOrder('order-1')
    return vi.mocked(pushRequest).mock.lastCall![0]()
  }
  it('tells the owner what to pack, and opens the app', async () => {
    expect(await orderCard('product', 'placed')).toMatchObject({
      to: ['owner-1'], request: { title: 'New product order', line2: '1 × Beard oil, 2 × Hair wax', accept: { path: '' } },
    })
  })
  it.each([['product', 'awaiting_payment'], ['product', 'cancelled'], ['plan', 'active']])('stays quiet for a %s that is %s', async (kind, status) => {
    expect(await orderCard(kind, status)).toBeNull()
  })
})

it('knows in core the same statuses of a running delivery as here', () => {
  expect([...beautyLiveStates].sort()).toEqual(['ready', ...deliveryStates].sort())
})
