import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const order = (status, next = []) => ({ status, next, events: [], lines: [] })

test('prices, counts and times are read from what is typed', () => {
  assert.equal(m.toPaise(' 19.99 '), 1999)
  assert.equal(m.toPaise('1,200'), undefined)
  assert.equal(m.rupees(123450), '₹1,234.50')
  assert.equal(m.toStock(''), null)
  assert.equal(m.toStock(' 12 '), 12)
  for (const wrong of ['-1', '1.5', 'ten', '100001']) assert.equal(m.toStock(wrong), undefined, wrong)
  assert.equal(m.toTime('9:05'), '09:05')
  assert.equal(m.toTime(''), '')
  for (const wrong of ['24:00', '9', '09:60', 'nine']) assert.equal(m.toTime(wrong), undefined, wrong)
  assert.equal(m.showHours('', ''), 'Always open')
  assert.equal(m.showHours('09:00', '22:00'), '09:00 to 22:00')
})

test('every status has a tab', () => {
  assert.equal(m.stageOf('created'), 'new')
  assert.equal(m.stageOf('confirmed'), 'packing')
  assert.equal(m.stageOf('preparing'), 'packing')
  assert.equal(m.stageOf('ready_for_pickup'), 'ready')
  assert.equal(m.stageOf('picked_up'), 'out')
  for (const done of ['delivered', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']) assert.equal(m.stageOf(done), 'past')
})

test('the first step is the usual next one', () => {
  assert.deepEqual(m.stepsFor(order('created', ['confirmed', 'cancelled_by_restaurant'])), ['confirmed'])
  assert.deepEqual(m.stepsFor(order('confirmed', ['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'])), ['preparing', 'ready_for_pickup'])
  assert.deepEqual(m.stepsFor(order('delivered')), [])
})

test('a change shown early offers what the server will offer', () => {
  assert.deepEqual(m.nextAfter('confirmed'), ['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'])
  assert.deepEqual(m.nextAfter('ready_for_pickup'), ['picked_up', 'cancelled_by_restaurant'])
  assert.deepEqual(m.nextAfter('picked_up'), ['delivered'])
  // A delivery partner has it: the store only packs, hands it over or cancels.
  assert.deepEqual(m.nextAfter('ready_for_pickup', true), ['cancelled_by_restaurant'])
  assert.deepEqual(m.nextAfter('picked_up', true), [])
  assert.equal(m.riderLine('reached_pickup'), 'The delivery partner is here. Hand over the order.')
  assert.deepEqual(m.nextAfter('cancelled_by_restaurant'), [])
})

test('the timeline of a cancelled order ends where it stopped', () => {
  const events = [{ status: 'created', reason: null, at: '2026-12-24T10:00:00.000Z' }, { status: 'cancelled_by_restaurant', reason: 'Closing soon', at: '2026-12-24T10:02:00.000Z' }]
  assert.deepEqual(m.timeline({ status: 'cancelled_by_restaurant', events }).map((row) => row.label), ['Order placed', 'Cancelled by you'])
  assert.equal(m.timeline({ status: 'created', events: events.slice(0, 1) }).filter((row) => row.at).length, 1)
})

test('stock is judged pack by pack', () => {
  assert.equal(m.stockOf({ stock: null }, 5), 'free')
  assert.equal(m.stockOf({ stock: 0 }, 5), 'out')
  assert.equal(m.stockOf({ stock: 5 }, 5), 'low')
  assert.equal(m.stockOf({ stock: 6 }, 5), 'in')
  assert.equal(m.productStock({ packs: [{ stock: 40 }, { stock: 0 }, { stock: 3 }] }, 5), 'out')
  assert.equal(m.productStock({ packs: [{ stock: null }, { stock: 3 }] }, 5), 'low')
  assert.equal(m.productStock({ packs: [{ stock: null }] }, 5), 'free')
})

test('prices of packs', () => {
  assert.equal(m.priceOf({ packs: [{ pricePaise: 4000 }, { pricePaise: 7500 }] }), 'From ₹40')
  assert.equal(m.priceOf({ packs: [{ pricePaise: 4000 }] }), '₹40')
  assert.equal(m.percentOff({ pricePaise: 8000, mrpPaise: 10000 }), 20)
  assert.equal(m.percentOff({ pricePaise: 8000, mrpPaise: 0 }), 0)
})

test('"ago" counts minutes for an hour', () => {
  const now = Date.parse('2026-12-24T10:30:00.000Z')
  assert.equal(m.ago('2026-12-24T10:29:40.000Z', now), 'Just now')
  assert.equal(m.ago('2026-12-24T10:18:00.000Z', now), '12 min ago')
})

test('a period ends today in India and counts both days in', () => {
  // 11 pm on 23 December in UTC is already the 24th in India.
  const now = Date.parse('2026-12-23T23:00:00.000Z')
  assert.equal(m.dayInIndia(now), '2026-12-24')
  assert.equal(m.dayInIndia(Date.parse('2026-12-23T18:29:59.000Z')), '2026-12-23')
  assert.deepEqual(m.rangeOf('today', now), { from: '2026-12-24', to: '2026-12-24' })
  assert.deepEqual(m.rangeOf('week', now), { from: '2026-12-18', to: '2026-12-24' })
  assert.deepEqual(m.rangeOf('month', now), { from: '2026-11-25', to: '2026-12-24' })
})

test('days, shares and names for the reports', () => {
  assert.equal(m.showDay('2026-12-04'), '4 Dec')
  assert.equal(m.showDay('2026-01-31'), '31 Jan')
  assert.equal(m.percentOf(1, 3), 33)
  assert.equal(m.percentOf(5, 0), 0)
  assert.equal(m.plural(1, 'order'), '1 order')
  assert.equal(m.plural(0, 'order'), '0 orders')
  assert.equal(m.plural(2, 'reply', 'replies'), '2 replies')
  assert.equal(m.firstName('  Asha  Verma '), 'Asha')
  assert.equal(m.firstName(''), 'Customer')
})
