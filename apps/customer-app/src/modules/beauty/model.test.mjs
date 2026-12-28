import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const service = {
  id: 's1',
  addons: [{ id: 'wash', label: 'Wash', minutes: 15, pricePaise: 20000 }],
  finishMinutes: 20,
  gapMinutes: 30,
  levelExtraPaise: { expert: 30000, senior: 10000 },
  options: [{ id: 'short', label: 'Short hair', minutes: 45, pricePaise: 90000 }],
}
const pick = { addonIds: ['wash'], optionId: 'short', service, staff: null }

test('a choice has its price, time and name', () => {
  assert.equal(m.priceOf(pick), 110000)
  assert.equal(m.priceOf({ ...pick, staff: { id: 'p', level: 'expert' } }), 140000)
  assert.equal(m.totalOf([pick, pick]), 220000)
  assert.equal(m.minutesOf(pick), 110)
  assert.equal(m.nameOf(pick), 'Short hair + Wash')
  assert.equal(m.isFromPrice(pick), true)
  assert.deepEqual(m.toItem(pick), { addonIds: ['wash'], optionId: 'short', serviceId: 's1', staffId: null })
})

test('days and times are those of the salon', () => {
  assert.equal(m.dateOf('2026-12-27T18:30:00Z'), '2026-12-28')
  assert.equal(m.showWhen('2026-12-28T04:30:00Z', '2026-12-28'), 'Today, 10:00 am')
  assert.equal(m.showWhen('2026-12-31T07:00:00Z', '2026-12-28'), 'Thu, 31 Dec, 12:30 pm')
  assert.deepEqual(m.nextDays('2026-12-31', 2), ['2026-12-31', '2027-01-01'])
  const hours = { Monday: [{ close: '20:00', open: '10:00' }] }
  assert.equal(m.hoursOn(hours, '2026-12-28'), '10:00 am – 8:00 pm')
  assert.equal(m.hoursOn(hours, '2026-12-29'), 'Closed')
})

test('free times are grouped by the part of the day', () => {
  const slot = (startAt) => ({ startAt })
  const parts = m.byDayPart([slot('2026-12-28T04:30:00Z'), slot('2026-12-28T06:30:00Z'), slot('2026-12-28T11:30:00Z')])
  assert.deepEqual(parts.map(([name, list]) => [name, list.length]), [['Morning', 1], ['Afternoon', 1], ['Evening', 1]])
})

test('says who has to answer', () => {
  const visit = (status, movedBy = '', items = []) => ({ items, movedBy, status })
  assert.equal(m.describe(visit('rescheduled', 'salon')), 'The salon asks for a new time')
  assert.equal(m.describe(visit('rescheduled', 'customer')), 'Waiting for the salon to accept the new time')
  assert.equal(m.describe(visit('confirmed', '', [{ state: 'proposed' }])), 'The salon suggests a change')
  assert.equal(m.isOpen('confirmed'), true)
  assert.equal(m.isOpen('declined'), false)
})

test('says what cancelling costs', () => {
  const rupees = (paise) => `₹${paise / 100}`
  assert.equal(m.cancelNote({ cancelFeePaise: null, paidPaise: 100 }, rupees), '')
  assert.equal(m.cancelNote({ cancelFeePaise: 0, paidPaise: 0 }, rupees), 'Cancelling now is free.')
  assert.equal(m.cancelNote({ cancelFeePaise: 25000, paidPaise: 100000 }, rupees), 'If you cancel now, ₹250 is kept and ₹750 goes to your wallet.')
})

test('a repair is free until its last day', () => {
  const now = Date.parse('2026-12-28T00:00:00Z')
  assert.equal(m.canRepair({ repairUntil: '2026-12-29T00:00:00Z', state: 'done' }, now), true)
  assert.equal(m.canRepair({ repairUntil: '2026-12-27T00:00:00Z', state: 'done' }, now), false)
  assert.equal(m.canRepair({ repairUntil: null, state: 'done' }, now), false)
})

test('services are shown for women, men or everyone', () => {
  const services = [{ forWhom: 'women', id: 1 }, { forWhom: 'men', id: 2 }, { forWhom: 'all', id: 3 }]
  const ids = (who) => m.servicesFor(services, who).map(({ id }) => id)
  assert.deepEqual(ids(), [1, 2, 3])
  assert.deepEqual(ids('women'), [1, 3])
  assert.deepEqual(ids('men'), [2, 3])
  assert.equal(m.asksWho(services), true)
  assert.equal(m.asksWho([services[2]]), false)
})

test('a wedding is planned by month', () => {
  assert.deepEqual(m.monthsFrom('2026-12-28', 40), ['2026-12', '2027-01', '2027-02'])
  assert.equal(m.showMonth('2027-01'), 'Jan 2027')
  assert.equal(m.showDay('2027-12-20', '2026-12-28'), 'Mon, 20 Dec 2027')
})

test('a package is offered when it helps', () => {
  const plan = (left, discountBps = 0, status = 'active') => ({ discountBps, kind: 'plan', sessions: [{ left, optionId: 'short', serviceId: 's1' }], status })
  assert.equal(m.plansFor([plan(1), plan(0), plan(0, 1000), plan(1, 0, 'completed')], [pick]).length, 2)
  assert.equal(m.savingOf({ pricePaise: 80000, worthPaise: 100000 }), 20000)
  assert.equal(m.savingOf({ pricePaise: 80000, worthPaise: 0 }), 0)
})

test('says what cancelling a purchase gives back', () => {
  const rupees = (paise) => `₹${paise / 100}`
  const note = (cancelRefundPaise, paidPaise, kind = 'plan') => m.saleCancelNote({ cancelRefundPaise, kind, paidPaise }, rupees)
  assert.equal(note(null, 100), '')
  assert.equal(note(0, 0, 'product'), 'Cancelling now is free.')
  assert.equal(note(40000, 80000), 'If you cancel now, ₹400 goes to your wallet for the visits you did not use.')
  assert.match(note(0, 50000, 'course'), /too late/)
})

test('the bar at the bottom shows only on the main pages', () => {
  assert.deepEqual(m.barOf([]), { isRoot: true, tab: 'home' })
  assert.deepEqual(m.barOf([{ name: 'market' }]), { isRoot: true, tab: 'market' })
  assert.deepEqual(m.barOf([{ name: 'salon' }]), { isRoot: false, tab: 'home' })
  assert.deepEqual(m.barOf([{ name: 'market' }, { name: 'shop' }]), { isRoot: false, tab: 'market' })
  assert.equal(m.barOf([{ name: 'salon' }, { name: 'book' }]), undefined)
})

test('popular salons have the best reviews and take bookings', () => {
  const salon = (id, rating, ratingCount, isAcceptingBookings = true) => ({ id, isAcceptingBookings, rating, ratingCount })
  const list = [salon('near', 0, 0), salon('closed', 5, 9, false), salon('good', 4.6, 3), salon('known', 4.6, 80)]
  assert.deepEqual(m.popularFirst(list).map(({ id }) => id), ['known', 'good', 'near', 'closed'])
})

test('a person without a photo has initials', () => {
  assert.equal(m.initialsOf('Asha Rao'), 'AR')
  assert.equal(m.initialsOf('Asha (Demo)'), 'A')
  assert.equal(m.initialsOf('  '), '')
})
