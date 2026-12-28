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
