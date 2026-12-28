import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { pushNotice } from '@/core/notifications/push'
import { postEntry } from '@/core/payments/wallet'
import { acceptOffer, bookingDue, cancelFor, cancelOwn, checkIn, markMissed, offerFree, onBookingPaid } from '../bookings.service'
import { HOUR, MINUTE } from '../rules'

vi.mock('@/core/orders/orders.service', () => ({ changeOrderStatus: vi.fn(), createOrder: vi.fn() }))
vi.mock('@/core/payments/wallet', () => ({ postEntry: vi.fn() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn() }))
vi.mock('@/config/database', () => ({
  db: {
    fitnessBooking: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    fitnessSession: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    fitnessVisit: { create: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn((run: (tx: unknown) => unknown) => run(db)),
  },
}))

const soon = (ms: number) => new Date(Date.now() + ms)

/** Asha's booking of two places for Rs 400, in a class for 2 that is full. */
function holds(status: string, { inMs = 24 * HOUR, paymentStatus = 'paid', deadlineAt = null as Date | null, waiting = [] as { orderId: string; places: number }[], capacity = 2 } = {}) {
  const startsAt = soon(inMs)
  const session = { id: 's1', name: 'Zumba', category: 'zumba', trainerName: 'Meera', note: '', status: 'scheduled', capacity, startsAt, endsAt: new Date(startsAt.getTime() + HOUR) }
  const row = {
    orderId: 'o1', kind: 'class', venueId: 'v1', sessionId: 's1', membershipId: null, guests: ['Ravi'], places: 2, startsAt, endsAt: session.endsAt,
    paymentStatus, deadlineAt, refundPaise: 0, cancelReason: '', createdAt: new Date(), customerName: 'Asha', customerPhone: '', review: null, session, venue: {},
    order: { status, customerId: 'asha', totalPaise: 40_000n },
  }
  vi.mocked(db.fitnessBooking.findFirst).mockImplementation((async ({ where }: { where: { paymentStatus?: string } }) => (where.paymentStatus ? null : row)) as never)
  vi.mocked(db.fitnessBooking.findUniqueOrThrow).mockResolvedValue(row as never)
  vi.mocked(db.fitnessBooking.findMany).mockResolvedValue(waiting.map((one) => ({ ...one, order: { customerId: `c-${one.orderId}` } })) as never)
  let held = 2
  vi.mocked(db.fitnessSession.findUniqueOrThrow).mockImplementation((async () => ({ ...session, held })) as never)
  vi.mocked(db.fitnessSession.update).mockImplementation((({ data }: { data: { held: { increment?: number; decrement?: number } } }) => {
    held += (data.held.increment ?? 0) - (data.held.decrement ?? 0)
  }) as never)
  vi.mocked(changeOrderStatus).mockImplementation(async ({ alsoSave }) => {
    await alsoSave!(db as never, row.order as never)
    return {} as never
  })
  return { held: () => held }
}
const refunded = () => vi.mocked(postEntry).mock.calls.at(-1)?.[1].amountPaise
const told = () => vi.mocked(pushNotice).mock.calls.map(([to, { title }]) => [to[0], title])
const offered = () => vi.mocked(db.fitnessBooking.update).mock.calls.map(([{ where }]) => where.orderId).filter((id) => id !== 'o1')

beforeEach(() => void vi.clearAllMocks())

describe('cancelling', () => {
  it('gives everything back more than 4 hours before, nothing later, and always frees the places', async () => {
    const early = holds('confirmed')
    await cancelOwn('asha', 'o1', '')
    expect(refunded()).toBe(40_000)
    expect(early.held()).toBe(0)

    const late = holds('confirmed', { inMs: 3 * HOUR })
    await cancelOwn('asha', 'o1', '')
    expect(refunded()).toBe(0)
    expect(late.held()).toBe(0)
  })
  it('gives everything back when the venue cancels, however late', async () => {
    holds('confirmed', { inMs: MINUTE })
    await cancelFor('all', 'o1', 'The trainer is ill.')
    expect(refunded()).toBe(40_000)
    expect(told()).toEqual([['asha', 'Your booking was cancelled']])
  })
  it('gives nothing back that was not paid', async () => {
    holds('awaiting_payment', { paymentStatus: 'due', deadlineAt: soon(MINUTE) })
    await cancelOwn('asha', 'o1', '')
    expect(refunded()).toBe(0)
  })
  it('is refused once the class started', async () => {
    holds('confirmed', { inMs: -MINUTE })
    await expect(cancelOwn('asha', 'o1', '')).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
  })
  it('frees no place for someone who only waited', async () => {
    const waiting = holds('waitlisted', { paymentStatus: 'due' })
    await cancelOwn('asha', 'o1', '')
    expect(waiting.held()).toBe(2)
  })
})

describe('the waitlist', () => {
  it('is offered the places strictly in order', async () => {
    const all = holds('confirmed', { waiting: [{ orderId: 'one', places: 1 }, { orderId: 'two', places: 1 }, { orderId: 'three', places: 1 }] })
    await cancelOwn('asha', 'o1', '')
    expect(offered()).toEqual(['one', 'two'])
    expect(all.held()).toBe(2)
    expect(told()).toEqual([['c-one', 'A place opened for you'], ['c-two', 'A place opened for you']])
  })
  it('does not jump over a group that does not fit', async () => {
    const group = holds('confirmed', { waiting: [{ orderId: 'group', places: 3 }, { orderId: 'single', places: 1 }] })
    await cancelOwn('asha', 'o1', '')
    expect(offered()).toEqual([])
    expect(group.held()).toBe(0)
  })
  it('is offered the new places when a class gets bigger', async () => {
    const bigger = holds('confirmed', { waiting: [{ orderId: 'one', places: 1 }, { orderId: 'two', places: 1 }], capacity: 3 })
    await offerFree('s1')
    expect(offered()).toEqual(['one'])
    expect(bigger.held()).toBe(3)
  })
  it('cannot take an offer that ended or was never made', async () => {
    for (const deadlineAt of [null, soon(-1000)]) {
      holds('waitlisted', { paymentStatus: 'due', deadlineAt })
      await expect(acceptOffer('asha', 'o1')).rejects.toMatchObject({ code: 'OFFER_ENDED' })
    }
    holds('waitlisted', { paymentStatus: 'due', deadlineAt: soon(MINUTE) })
    await acceptOffer('asha', 'o1')
    expect(vi.mocked(changeOrderStatus).mock.calls.at(-1)![0].to).toBe('awaiting_payment')
  })
})

describe('paying and coming in', () => {
  it('asks for money only while the place is held', async () => {
    holds('awaiting_payment', { paymentStatus: 'due', deadlineAt: soon(MINUTE) })
    expect(await bookingDue(db as never, 'o1')).toBe(40_000)
    holds('awaiting_payment', { paymentStatus: 'due', deadlineAt: soon(-1000) })
    await expect(bookingDue(db as never, 'o1')).rejects.toMatchObject({ code: 'NOTHING_TO_PAY' })
  })
  it('counts a payment once, so a second one goes to the balance', async () => {
    vi.mocked(db.fitnessBooking.updateMany).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
    expect(await onBookingPaid(db as never, 'o1', 40_000)).toBe(true)
    expect(await onBookingPaid(db as never, 'o1', 40_000)).toBe(false)
    expect(vi.mocked(db.fitnessBooking.updateMany).mock.calls[0]![0].where).toEqual({
      orderId: 'o1', paymentStatus: 'due', order: { status: 'awaiting_payment', totalPaise: 40_000 },
    })
  })
  it('writes down who did not come once entry is closed, and gives nothing back', async () => {
    holds('confirmed', { inMs: -9 * MINUTE })
    await expect(markMissed({ venueId: 'v1' }, 'o1', 'boss')).rejects.toMatchObject({ code: 'NOT_NOW' })
    holds('confirmed', { inMs: -11 * MINUTE })
    await markMissed({ venueId: 'v1' }, 'o1', 'boss')
    expect(vi.mocked(changeOrderStatus).mock.calls.at(-1)![0].to).toBe('no_show')
    expect(refunded()).toBe(0)
    holds('checked_in', { inMs: -11 * MINUTE })
    await expect(markMissed({ venueId: 'v1' }, 'o1', 'boss')).rejects.toMatchObject({ code: 'NOT_CONFIRMED' })
  })
  it('lets a late person in only when the partner marks them', async () => {
    holds('confirmed', { inMs: -20 * MINUTE })
    await expect(checkIn({ venueId: 'v1' }, 'o1', 'boss')).rejects.toMatchObject({ code: 'NOT_NOW' })
    await checkIn({ venueId: 'v1' }, 'o1', 'boss', true)
    expect(vi.mocked(db.fitnessVisit.create).mock.calls[0]![0].data).toMatchObject({ people: 2, what: 'Zumba' })
    holds('checked_in')
    await expect(checkIn({ venueId: 'v1' }, 'o1', 'boss', true)).rejects.toMatchObject({ code: 'ALREADY_USED' })
  })
})
