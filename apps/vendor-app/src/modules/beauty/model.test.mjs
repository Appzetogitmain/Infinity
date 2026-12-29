import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const item = (state) => ({ state })

test('prices are read and shown in rupees', () => {
  assert.equal(m.toPaise('499.5'), 49950)
  assert.equal(m.toPaise('12a'), undefined)
  assert.equal(m.toPaise(''), undefined)
  assert.equal(m.rupees(49950), '₹499.50')
  assert.equal(m.rupees(-10000), '−₹100')
})

test('dates and times are Indian', () => {
  assert.equal(m.dateOf('2026-12-27T18:30:00Z'), '2026-12-28')
  assert.equal(m.showTime('2026-12-28T04:30:00Z'), '10:00 am')
  assert.equal(m.showTime('2026-12-28T06:35:00Z'), '12:05 pm')
  assert.equal(m.addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(m.showDay('2026-12-28', '2026-12-28'), 'Today')
  assert.equal(m.showDay('2026-12-29', '2026-12-28'), 'Tomorrow')
  assert.equal(m.showDay('2027-01-04', '2026-12-28'), 'Mon, 4 Jan')
  assert.equal(m.showDay('2027-12-20', '2026-12-28'), 'Mon, 20 Dec 2027')
})

test('the salon answers new requests and new times from the customer only', () => {
  assert.equal(m.isWaiting({ movedBy: '', status: 'requested' }), true)
  assert.equal(m.isWaiting({ movedBy: 'customer', status: 'rescheduled' }), true)
  assert.equal(m.isWaiting({ movedBy: 'salon', status: 'rescheduled' }), false)
  assert.equal(m.isWaiting({ movedBy: '', status: 'confirmed' }), false)
})

test('a bill needs every service finished', () => {
  assert.equal(m.canBill({ items: [item('done'), item('refused')], status: 'in_service' }), true)
  assert.equal(m.canBill({ items: [item('done'), item('planned')], status: 'in_service' }), false)
  assert.equal(m.canBill({ items: [item('done'), item('proposed')], status: 'in_service' }), false)
  assert.equal(m.canBill({ items: [item('done')], status: 'completed' }), false)
})

test('hours go to the form and back', () => {
  const week = { Monday: [{ close: '18:00', open: '10:00' }] }
  assert.deepEqual(m.toForm(week).Tuesday, [])
  assert.deepEqual(m.fromForm(m.toForm(week)), week)
  assert.equal(m.maskTime('0930'), '09:30')
  assert.equal(m.maskTime('09'), '09')
})

test('minutes and lists are read from text', () => {
  assert.equal(m.toMinutes('45'), 45)
  assert.equal(m.toMinutes(''), 0)
  assert.ok(Number.isNaN(m.toMinutes('abc')))
  assert.deepEqual(m.toList('Wax, Aloe gel, Wax, '), ['Wax', 'Aloe gel'])
})

test('a new salon is told what is missing', () => {
  const service = { category: 'hair', id: 's', isActive: true }
  const chair = { isActive: true, kind: 'chair' }
  const person = { isActive: true, serviceIds: ['s'] }
  assert.deepEqual(m.missingSteps({ chairs: [], services: [], staff: [] }), ['services', 'chairs', 'staff'])
  assert.deepEqual(m.missingSteps({ chairs: [chair], services: [service], staff: [{ ...person, serviceIds: [] }] }), ['staff'])
  assert.deepEqual(m.missingSteps({ chairs: [chair], services: [service], staff: [person] }), [])
})

test('spa needs a room, and skin care takes a room or a chair', () => {
  const staff = [{ isActive: true, serviceIds: ['s'] }]
  const missing = (category, ...kinds) =>
    m.missingSteps({ chairs: kinds.map((kind) => ({ isActive: true, kind })), services: [{ category, id: 's', isActive: true }], staff })
  assert.deepEqual(missing('spa', 'chair'), ['rooms'])
  assert.deepEqual(missing('spa', 'room'), [])
  assert.deepEqual(missing('skin', 'room'), [])
  assert.deepEqual(missing('skin', 'chair'), [])
  assert.deepEqual(missing('makeup', 'room'), ['chairs'])
})

test('laser needs a room, and bridal takes a room or a chair', () => {
  const staff = [{ isActive: true, serviceIds: ['s'] }]
  const missing = (category, kind) => m.missingSteps({ chairs: [{ isActive: true, kind }], services: [{ category, id: 's', isActive: true }], staff })
  assert.deepEqual(missing('laser', 'chair'), ['rooms'])
  assert.deepEqual(missing('laser', 'room'), [])
  assert.deepEqual(missing('bridal', 'room'), [])
  assert.deepEqual(missing('bridal', 'chair'), [])
})

test('numbers, percentages and dates are read from text', () => {
  assert.equal(m.toBps('12.5'), 1250)
  assert.equal(m.toBps(''), 0)
  assert.ok(Number.isNaN(m.toBps('x')))
  assert.equal(m.toCount('12'), 12)
  assert.ok(Number.isNaN(m.toCount('')))
  assert.equal(m.maskDate('20270201'), '2027-02-01')
  assert.equal(m.maskDate('2027-0'), '2027-0')
})

test('the diary shows the week from Monday, and who comes next', () => {
  assert.deepEqual(m.weekOf('2027-01-03').map(({ number }) => number), [28, 29, 30, 31, 1, 2, 3])
  assert.equal(m.weekOf('2026-12-28')[0].name, 'Mon')
  const visit = (id, status, hour) => ({ endAt: `2026-12-28T${hour + 1}:00:00Z`, id, startAt: `2026-12-28T${hour}:00:00Z`, status })
  const now = Date.parse('2026-12-28T12:30:00Z')
  const list = [visit('late', 'confirmed', 15), visit('over', 'confirmed', 10), visit('soon', 'confirmed', 13), visit('off', 'cancelled', 12)]
  assert.equal(m.nextUp(list, now).id, 'soon')
  assert.equal(m.nextUp([...list, visit('here', 'in_service', 14)], now).id, 'here')
  assert.equal(m.nextUp([], now), undefined)
  assert.equal(m.stepOf('checked_in'), 2)
  assert.equal(m.stepOf('no_show'), undefined)
  assert.equal(m.initialsOf('Asha (Demo)'), 'A')
})

test('a new booking says how long the salon has, and how it is refused', () => {
  const now = Date.parse('2027-01-05T05:30:00Z')
  const after = (seconds) => m.timeLeft(new Date(now + seconds * 1000).toISOString(), now)
  assert.equal(after(245), '4:05')
  assert.equal(after(3599), '59:59')
  assert.equal(after(7800), '2 h 10 min')
  assert.equal(after(0), '')
  assert.equal(after(-5), '')
  assert.equal(m.refusal('requested'), 'declined')
  assert.equal(m.refusal('rescheduled'), 'cancelled')
  assert.equal(m.refusal('confirmed'), 'cancelled')
  // A new time of the same visit is a new question.
  assert.notEqual(m.askKey({ id: 'a', startAt: '1' }), m.askKey({ id: 'a', startAt: '2' }))
  // 05:30 UTC is 11 in the morning in India.
  assert.equal(m.greeting(now), 'Good morning')
  assert.equal(m.greeting(now + 2 * 3_600_000), 'Good afternoon')
  assert.equal(m.greeting(now + 7 * 3_600_000), 'Good evening')
})

test('bookings and orders stand in one list, the newest first', () => {
  const at = (day) => ({ createdAt: `2026-12-${day}T10:00:00Z` })
  const list = m.mixed([{ id: 'v1', ...at(20) }, { id: 'v2', ...at(24) }], [{ id: 's1', kind: 'product', ...at(22) }, { id: 's2', kind: 'plan', ...at(26) }])
  const ids = (part) => list.filter((work) => m.inPart(work, part)).map(({ visit, sale }) => (visit ?? sale).id)
  assert.deepEqual(ids('all'), ['s2', 'v2', 's1', 'v1'])
  assert.deepEqual(ids('visits'), ['v2', 'v1'])
  assert.deepEqual(ids('products'), ['s1'])
  assert.deepEqual(ids('others'), ['s2'])
})
