import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

test('prices, times and counts are read from what is typed', () => {
  assert.equal(m.toPaise(' 1499.50 '), 149950)
  assert.equal(m.toPaise('1,499'), undefined)
  assert.equal(m.rupees(12345050), '₹1,23,450.50')
  assert.equal(m.toTime('6:30'), '06:30')
  assert.equal(m.toTime('25:00'), undefined)
  assert.equal(m.toCount('20'), 20)
  assert.equal(m.toCount('2.5'), undefined)
})

test('days and times are those of India', () => {
  assert.deepEqual(m.nextDays(2, new Date('2026-12-31T18:30:00Z')), ['2027-01-01', '2027-01-02'])
  assert.equal(m.showDay('2026-12-24'), 'Thu 24 Dec')
  assert.equal(m.dayOf('2026-12-24T18:29:00Z'), '2026-12-24')
  assert.equal(m.showTime('2026-12-24T00:35:00Z'), '6:05 am')
  assert.equal(m.momentOf('2026-12-24', '06:30'), '2026-12-24T01:00:00.000Z')
})

test('weeks follow each other, before and after today', () => {
  const now = new Date('2026-12-31T18:30:00Z')
  assert.deepEqual([m.weekFrom(0, now)[0], m.weekFrom(0, now)[6]], ['2027-01-01', '2027-01-07'])
  assert.equal(m.weekFrom(1, now)[0], '2027-01-08')
  assert.equal(m.weekFrom(-1, now)[6], '2026-12-31')
  // The last repeat of a class that starts on the last allowed day can still be opened.
  assert.ok(m.weekFrom(m.TIMETABLE_WEEKS, now).at(-1) >= m.nextDays(1, now, 90 + 11 * 7)[0])
  assert.ok(m.weekFrom(m.FIRST_CLASS_WEEKS, now).at(-1) >= m.nextDays(1, now, 90)[0])
})

test('someone is absent only after entry closed', () => {
  const start = '2026-12-24T10:00:00.000Z'
  assert.equal(m.canBeMissed(start, new Date('2026-12-24T10:10:00Z')), false)
  assert.equal(m.canBeMissed(start, new Date('2026-12-24T10:10:01Z')), true)
})

test('the list of a class starts with those who come, then the waitlist in order', () => {
  const one = (id, status, waitlistNumber = null) => ({ id, status, waitlistNumber, createdAt: id })
  const sorted = m.sortRoster([one('a', 'cancelled'), one('b', 'waitlisted', 2), one('c', 'waitlisted', 1), one('d', 'confirmed'), one('e', 'awaiting_payment')])
  assert.deepEqual(sorted.map(({ id }) => id), ['d', 'e', 'c', 'b', 'a'])
})

test('members are in the right group', () => {
  const groups = (member) => m.memberGroups.map(([id]) => id).filter((id) => m.inGroup(member, id))
  assert.deepEqual(groups({ status: 'active', daysLeft: 7 }), ['current', 'ending'])
  assert.deepEqual(groups({ status: 'active', daysLeft: 8 }), ['current'])
  assert.deepEqual(groups({ status: 'frozen', daysLeft: 3 }), ['current', 'frozen'])
  assert.deepEqual(groups({ status: 'expired', daysLeft: 0 }), ['past'])
  assert.deepEqual(groups({ status: 'awaiting_payment', daysLeft: 0 }), [])
})

test('reads the 6 digits of a QR code, and nothing else', () => {
  assert.equal(m.codeIn('482913'), '482913')
  assert.equal(m.codeIn(' 482 913 '), '482913')
  for (const text of ['', '48291', '4829131', 'https://example.com/482913']) assert.equal(m.codeIn(text), undefined)
})

test('reads a day the way people in India write it', () => {
  for (const text of ['25-12-2026', '25/12/2026', '2026-12-25']) assert.equal(m.toDay(text), '2026-12-25')
  assert.equal(m.toDay('5.1.2027'), '2027-01-05')
  for (const text of ['', '31-02-2027', '25-12', '12-25-2026', 'soon']) assert.equal(m.toDay(text), undefined)
})
