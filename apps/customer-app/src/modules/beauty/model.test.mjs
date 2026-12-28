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
