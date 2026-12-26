import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

test('days and times are those of India', () => {
  assert.equal(m.today(new Date('2026-12-31T18:30:00Z')), '2027-01-01')
  assert.deepEqual(m.daysFrom('2026-12-31', 2), ['2026-12-31', '2027-01-01'])
  assert.equal(m.showDay('2026-12-24', '2026-12-24'), 'Today')
  assert.equal(m.showDay('2026-12-25', '2026-12-24'), 'Fri 25 Dec')
  assert.equal(m.fullDay('2027-02-04'), '4 Feb 2027')
  assert.equal(m.showTime('2026-12-24T06:30:00Z'), '12:00 pm')
})

test('a membership pays for the customer and not for guests', () => {
  assert.equal(m.totalOf(20000, 0, false), 20000)
  assert.equal(m.totalOf(20000, 0, true), 0)
  assert.equal(m.totalOf(20000, 2, true), 40000)
  assert.equal(m.guestProblem(['Ravi', ' ']), 'Enter the name of each guest.')
  assert.equal(m.guestProblem([]), '')
})

test('only a membership that is valid on the day of the class pays for it', () => {
  const session = { venue: { id: 'gym' }, startsAt: '2027-01-10T04:00:00Z' }
  const member = { venue: { id: 'gym' }, status: 'active', plan: { includesClasses: true }, startDay: '2027-01-01', endDay: '2027-01-31', freeze: null }
  assert.equal(m.coveringMembership([member], session), member)
  for (const wrong of [
    { venue: { id: 'other' } }, { status: 'expired' }, { plan: { includesClasses: false } }, { startDay: '2027-01-11' }, { endDay: '2027-01-09' },
    { freeze: { from: '2027-01-10', to: '2027-01-10' } },
  ]) assert.equal(m.coveringMembership([{ ...member, ...wrong }], session), undefined, JSON.stringify(wrong))
})

test('bookings that are still to come go first', () => {
  const one = (id, status, startsAt) => ({ id, status, startsAt })
  const { upcoming, past } = m.splitBookings([
    one('a', 'completed', '2027-01-01'), one('b', 'confirmed', '2027-01-09'), one('c', 'waitlisted', '2027-01-08'), one('d', 'cancelled', '2027-01-05'),
  ])
  assert.deepEqual(upcoming.map(({ id }) => id), ['c', 'b'])
  assert.deepEqual(past.map(({ id }) => id), ['d', 'a'])
})

test('the time to pay counts down to nothing', () => {
  const now = Date.parse('2027-01-01T00:00:00Z')
  assert.equal(m.timeLeft('2027-01-01T00:09:05Z', now), '9:05')
  assert.equal(m.timeLeft('2027-01-01T00:00:00Z', now), '')
})

test('a renewal starts the day after, or today when it ended before', () => {
  const at = (status, endDay) => m.renewalDay({ endDay, status }, 30, '2027-01-10')
  assert.equal(at('active', '2027-01-20'), '2027-01-21')
  assert.equal(at('active', '2027-02-08'), '2027-02-09')
  assert.equal(at('active', '2027-02-09'), undefined)
  assert.equal(at('expired', '2026-12-01'), '2027-01-10')
  assert.equal(at('cancelled', '2027-01-20'), undefined)
})
