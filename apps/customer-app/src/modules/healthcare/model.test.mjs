import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

test('shows Indian dates and times wherever the phone is', () => {
  assert.equal(m.dateOf('2026-12-27T18:30:00Z'), '2026-12-28')
  assert.equal(m.showTime('2026-12-28T04:30:00Z'), '10:00 am')
  assert.equal(m.showTime('2026-12-28T06:35:00Z'), '12:05 pm')
  assert.equal(m.showWhen('2026-12-29T04:30:00Z', '2026-12-28'), 'Tomorrow, 10:00 am')
  assert.equal(m.showDay('2026-12-31', '2026-12-28'), 'Thu, 31 Dec')
})

test('sorts free times into the parts of a day', () => {
  const slot = (startAt) => ({ startAt, endAt: startAt })
  const parts = m.byDayPart([slot('2026-12-28T04:30:00Z'), slot('2026-12-28T06:30:00Z'), slot('2026-12-28T11:30:00Z')])
  assert.deepEqual(parts.map(([name]) => name), ['Morning', 'Afternoon', 'Evening'])
})

test('says what cancelling costs', () => {
  const rupees = (paise) => `₹${paise / 100}`
  assert.equal(m.cancelNote({ cancelFeePaise: null, paidPaise: 0 }, rupees), '')
  assert.equal(m.cancelNote({ cancelFeePaise: 0, paidPaise: 0 }, rupees), 'Cancelling now is free.')
  assert.match(m.cancelNote({ cancelFeePaise: 1000, paidPaise: 5000 }, rupees), /₹10 is kept and ₹40/)
})

test('builds the search', () => {
  assert.equal(m.searchQuery({ search: ' ', specialty: undefined, place: undefined }), '')
  assert.equal(m.searchQuery({ search: 'eye & ear', specialty: 'eye', place: { latitude: 1, longitude: 2 } }), '?latitude=1&longitude=2&specialty=eye&search=eye%20%26%20ear')
})

test('says when a call can be joined', () => {
  const call = { from: '2026-12-28T04:20:00Z', until: '2026-12-28T05:15:00Z', isClinicIn: false }
  const at = (iso) => m.callNote(call, Date.parse(iso), '2026-12-28')
  assert.equal(m.callNote(null, 0, '2026-12-28'), null)
  assert.deepEqual(at('2026-12-28T04:00:00Z'), { canJoin: false, note: 'You can join from Today, 9:50 am.' })
  assert.equal(at('2026-12-28T04:20:00Z').canJoin, true)
  assert.equal(at('2026-12-28T05:15:00Z'), null)
})

test('names a started visit by its kind, and shows how long one takes', () => {
  assert.equal(m.describe('arrived'), 'You are at the clinic')
  assert.equal(m.describe('arrived', 'home'), 'The visit has started')
  assert.equal(m.describe('confirmed', 'video'), 'Confirmed')
  assert.deepEqual([45, 60, 90].map(m.showMinutes), ['45 min', '1 h', '1 h 30 min'])
})

test('opens the lists that the admin shows, online too before calls work', () => {
  const home = { services: [{ id: 'checkup', isShown: true }, { id: 'online', isShown: true }, { id: 'clinic', isShown: false }, { id: 'records', isShown: true }] }
  assert.deepEqual(m.listsOf(home), ['checkup', 'online'])
})

test('has every list in one tab', () => {
  assert.deepEqual([...m.tabLists.doctors, ...m.tabLists.care].sort(), ['checkup', 'clinic', 'doctors', 'home', 'hospital', 'online'])
})

test('finds the next appointment', () => {
  const one = (id, status, day) => ({ id, status, startAt: `2026-12-${day}T04:30:00Z`, endAt: `2026-12-${day}T05:00:00Z` })
  const now = Date.parse('2026-12-28T04:45:00Z')
  const list = [one('later', 'confirmed', 30), one('now', 'arrived', 28), one('past', 'confirmed', 27), one('off', 'cancelled', 29)]
  assert.equal(m.nextOf(list, now).id, 'now')
  assert.equal(m.nextOf([list[2], list[3]], now), undefined)
})

test('greets by the time of the day', () => {
  assert.deepEqual([4, 5, 11, 12, 16, 17].map(m.greetingOf), ['Good evening', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening'])
})

test('gives the top banner the shape of its picture, within limits', () => {
  assert.equal(m.bannerShape(1200, 600), 2)
  assert.equal(m.bannerShape(1983, 793).toFixed(1), '2.5')
  assert.equal(m.bannerShape(600, 900), 1.6)
  assert.equal(m.bannerShape(4000, 400), 3.2)
  assert.equal(m.bannerShape(0, 0), 2)
})
