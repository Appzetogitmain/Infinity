import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const startAt = '2026-12-28T05:00:00Z'
const at = (iso) => Date.parse(iso)

test('offers only the steps the server takes', () => {
  assert.deepEqual(m.stepsFor({ status: 'requested', startAt }, 0), ['confirmed', 'declined'])
  assert.deepEqual(m.stepsFor({ status: 'confirmed', startAt }, at('2026-12-27T05:00:00Z')), ['cancelled'])
  assert.deepEqual(m.stepsFor({ status: 'confirmed', startAt }, at('2026-12-28T04:00:00Z')), ['arrived', 'cancelled'])
  assert.deepEqual(m.stepsFor({ status: 'confirmed', startAt }, at('2026-12-28T06:00:00Z')), ['arrived', 'no_show', 'cancelled'])
  assert.deepEqual(m.stepsFor({ status: 'awaiting_payment', startAt }, 0), [])
  assert.deepEqual(m.stepsFor({ status: 'completed', startAt }, 0), [])
})

test('knows the days of a period in the history', () => {
  assert.deepEqual(m.historyDays('today', '2027-01-03'), { from: '2027-01-03', to: '2027-01-03' })
  assert.deepEqual(m.historyDays('week', '2027-01-03'), { from: '2026-12-28', to: '2027-01-03' })
  assert.deepEqual(m.historyDays('month', '2027-01-03'), { from: '2027-01-01', to: '2027-01-03' })
  assert.deepEqual(m.historyDays('lastMonth', '2027-01-03'), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(m.historyDays('all', '2027-01-03'), {})
  assert.equal(m.showDate('2026-12-31'), '31 Dec 2026')
})

test('puts every booking of the first page in its group', () => {
  const now = at('2026-12-28T06:00:00Z')
  const one = (id, status, startAt) => ({ id, startAt, status })
  const list = [
    one('later', 'confirmed', '2026-12-30T05:00:00Z'), one('soon', 'confirmed', '2026-12-29T05:00:00Z'), one('new', 'requested', '2026-12-29T05:00:00Z'),
    one('today', 'confirmed', '2026-12-28T08:00:00Z'), one('open', 'arrived', '2026-12-27T05:00:00Z'), one('old', 'completed', '2026-12-20T05:00:00Z'),
    one('changed', 'confirmed', '2026-12-28T05:00:00Z'),
  ]
  const groups = m.groupBookings(list, [one('changed', 'completed', '2026-12-28T05:00:00Z')], now)
  assert.deepEqual(groups.map(([name, found]) => [name, found.map(({ id }) => id)]), [
    ['Today', ['today']], ['Earlier, not finished', ['open']], ['Upcoming', ['soon', 'later']], ['Past', ['changed', 'old']],
  ])
})

test('tells the clinic about whoever booked', () => {
  assert.equal(m.customerNote({ missed: 0, visits: 0 }), 'New customer here')
  assert.equal(m.customerNote({ missed: 2, visits: 1 }), '1 earlier visit here, did not come 2 times in a year')
})

test('reads rupees as whole paise', () => {
  assert.equal(m.toPaise('500'), 50000)
  assert.equal(m.toPaise('499.50'), 49950)
  assert.ok(Number.isNaN(m.toPaise('')))
  assert.ok(Number.isNaN(m.toPaise('5,00')))
})

test('keeps working hours through the form, without closed days', () => {
  const hours = { Monday: [{ open: '10:00', close: '14:00' }] }
  assert.deepEqual(m.fromForm(m.toForm(hours)), hours)
  assert.equal(m.maskTime('0930'), '09:30')
})

test('starts an online consultation in the call, not with a button', () => {
  const call = { from: '2026-12-28T04:50:00Z', until: '2026-12-28T05:45:00Z', isClinicIn: false }
  const one = { call, mode: 'video', startAt, status: 'confirmed' }
  assert.equal(m.canJoin(call, at('2026-12-28T04:49:00Z')), false)
  assert.equal(m.canJoin(call, at('2026-12-28T04:50:00Z')), true)
  assert.equal(m.canJoin(null, at('2026-12-28T05:00:00Z')), false)
  assert.deepEqual(m.stepsFor(one, at('2026-12-28T05:10:00Z')), ['cancelled'])
  assert.deepEqual(m.stepsFor({ ...one, call: { ...call, isClinicIn: true } }, at('2026-12-28T05:10:00Z')), ['no_show', 'cancelled'])
  assert.deepEqual(m.stepsFor({ ...one, status: 'arrived' }, at('2026-12-28T05:10:00Z')), ['completed', 'cancelled'])
})

test('says how long there is to answer', () => {
  const now = at('2026-12-28T05:00:00Z')
  assert.equal(m.timeLeft('2026-12-28T05:04:05Z', now), '4:05')
  assert.equal(m.timeLeft('2026-12-28T07:10:00Z', now), '2 h 10 min')
  assert.equal(m.timeLeft('2026-12-28T04:59:00Z', now), '')
})

test('refuses a request, and cancels what was confirmed', () => {
  assert.equal(m.refusal('requested'), 'declined')
  assert.equal(m.refusal('confirmed'), 'cancelled')
})
