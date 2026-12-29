import assert from 'node:assert/strict'
import { test } from 'node:test'
import { leaveOf, nextStep, rupees, showWhen, toExtras, todayOf, whatIn } from './model.ts'

const now = new Date('2026-12-28T12:00:00').getTime()

test('a visit time in words', () => {
  assert.equal(showWhen('2026-12-28T15:30:00', now), 'Today, 3:30 pm')
  assert.equal(showWhen('2026-12-29T00:05:00', now), 'Tomorrow, 12:05 am')
  assert.equal(showWhen('2027-01-02T10:00:00', now), 'Sat 2 Jan, 10:00 am')
})

test('the steps of a job, with a code to start and to finish', () => {
  const step = (status, extrasStatus = 'none') => nextStep({ extrasStatus, status })
  assert.equal(step('assigned').to, 'on_the_way')
  assert.ok(step('on_the_way').code)
  assert.equal(step('in_progress').to, 'work_done')
  assert.equal(step('in_progress', 'asked'), undefined)
  assert.ok(step('work_done').code)
  assert.equal(step('completed'), undefined)
})

test('added work needs a name, a price and a quantity', () => {
  assert.deepEqual(toExtras([{ name: ' New tap ', price: '249.50', quantity: '2' }]), [{ name: 'New tap', pricePaise: 24950, quantity: 2 }])
  assert.equal(toExtras([{ name: 'Tap', price: '', quantity: '1' }]), undefined)
  assert.equal(toExtras([{ name: 'Tap', price: '10', quantity: '1.5' }]), undefined)
  assert.equal(toExtras([]), undefined)
})

test('the figures of today', () => {
  const at = '2026-12-28T09:00:00'
  const jobs = [
    { earnPaise: 20000, scheduledAt: at, status: 'completed' },
    { earnPaise: 10000, scheduledAt: at, status: 'on_the_way' },
    { earnPaise: 50000, scheduledAt: '2026-12-27T09:00:00', status: 'completed' },
    { earnPaise: 50000, scheduledAt: at, status: 'cancelled_by_customer' },
  ]
  assert.deepEqual(todayOf(jobs, now), { done: 1, earnedPaise: 20000, open: 1 })
})

test('what is booked, and money', () => {
  assert.equal(whatIn({ items: [{ name: 'Sofa', options: ['3 Seat'], quantity: 2 }, { name: 'Fan', options: [], quantity: 1 }] }), 'Sofa: 3 Seat × 2\nFan')
  assert.equal(rupees(123450), '₹1,234.5')
})

test('time away in hours, or in whole days', () => {
  const span = (...args) => {
    const { startsAt, endsAt } = leaveOf(...args, now)
    return [new Date(startsAt), new Date(endsAt)].map((d) => `${d.getDate()} ${d.getHours()}h`)
  }
  assert.deepEqual(span('hours', 0, 3), ['28 12h', '28 15h'])
  assert.deepEqual(span('days', 0, 1), ['28 12h', '29 0h'])
  assert.deepEqual(span('days', 1, 2), ['29 0h', '31 0h'])
})
