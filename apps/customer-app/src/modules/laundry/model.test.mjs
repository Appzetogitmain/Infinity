import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const rate = (unit, more = {}) => ({ expressPaise: 0, group: 'any', id: unit, isActive: true, minimum: 0, name: unit, pricePaise: 100, service: 'wash_fold', unit, ...more })
const order = (more) => ({ duePaise: 0, kind: 'collect', payBy: 'online', pickupBy: 'infinity', returnBy: 'infinity', startCode: '', status: 'accepted', tasks: [], ...more })
const task = (more) => ({ by: 'infinity', code: '', leg: 'pickup', status: 'assigned', ...more })

test('the cart starts at a useful amount and goes in the steps of its unit', () => {
  let lines = m.changeLine([], rate('kg'), 1)
  assert.equal(m.quantityOf(lines, 'kg'), 3000)
  lines = m.changeLine(lines, rate('kg'), 1)
  assert.equal(m.quantityOf(lines, 'kg'), 3500)
  assert.equal(m.quantityOf(m.changeLine([], rate('piece'), 1), 'piece'), 1000)
  assert.equal(m.quantityOf(m.changeLine([], rate('kg', { minimum: 5000 }), 1), 'kg'), 5000)
  assert.deepEqual(m.changeLine(m.changeLine([], rate('piece'), 1), rate('piece'), -1), [])
  assert.deepEqual(m.changeLine(m.changeLine([], rate('kg', { minimum: 5000 }), 1), rate('kg', { minimum: 5000 }), -1), [])
  assert.deepEqual(m.changeLine([], rate('piece'), -1), [])
  assert.equal(m.areaOf(6, 8), 48000)
  assert.equal(m.areaOf(0, 8), 0)
})

test('work at home is a visit', () => {
  assert.equal(m.kindFor(['home', 'shop']), 'visit')
  assert.equal(m.kindFor(['shop']), 'collect')
  assert.deepEqual(m.placesOf([], 'wash_fold'), [])
})

test('shows only the code that is needed now', () => {
  assert.deepEqual(m.codeNow(order({ tasks: [task({ code: '1111' })] })).code, '1111')
  const back = order({ status: 'out_for_delivery', tasks: [task({}), task({ code: '2222', leg: 'return' })] })
  assert.equal(m.codeNow(back).title, 'Delivery code')
  assert.equal(m.codeNow(order({ status: 'ready', tasks: [task({ by: 'counter', code: '3333', leg: 'return' })] })).title, 'Code for the counter')
  // Before the professional is there, nobody should ask for the start code.
  assert.equal(m.codeNow(order({ kind: 'visit', startCode: '4444' })), undefined)
  assert.equal(m.codeNow(order({ kind: 'visit', startCode: '4444', status: 'confirmed' })).code, '4444')
})

test('says what comes next', () => {
  assert.equal(m.describe(order({ duePaise: 100, status: 'confirmed' })).title, 'Pay to start')
  assert.equal(m.describe(order({ duePaise: 100, payBy: 'cash', status: 'confirmed' })).title, 'Confirmed')
  assert.equal(m.describe(order({ pickupBy: 'counter' })).title, 'Bring it to the shop')
  assert.equal(m.describe(order({ refundPaise: 0, status: 'cancelled' })).body, 'You paid nothing.')
  assert.equal(m.describe(order({ refundPaise: 100, status: 'cancelled' })).body, 'What you paid is in your wallet.')
  assert.equal(m.stepNow({ kind: 'collect', status: 'cancelled' }), -1)
  assert.equal(m.stepNow({ kind: 'collect', status: 'completed' }), m.stepNames('collect').length - 1)
  assert.equal(m.stepNow({ kind: 'visit', status: 'completed' }), m.stepNames('visit').length - 1)
})

test('days and windows are those of India', () => {
  assert.equal(m.dayOf('2026-12-28T19:00:00Z'), '2026-12-29')
  assert.equal(m.windowText('2026-12-29T04:30:00Z', '2026-12-28'), 'Tomorrow, 10 am – 12 pm')
  assert.equal(m.dayText('2026-12-28', '2026-12-28'), 'Today')
  assert.match(m.dayText('2027-01-02', '2026-12-28'), /2 Jan/)
})

test('a quote names only what changed', () => {
  const line = (more) => ({ before: 1000, beforePaise: 100, isAccepted: true, name: 'a', pricePaise: 100, quantity: 1000, unit: 'piece', ...more })
  assert.deepEqual(m.changesIn([line({})]), [])
  assert.equal(m.changesIn([line({ quantity: 2000 }), line({ isAccepted: false }), line({ pricePaise: 90 })]).length, 3)
})

test('a plan shows a bar only for what it has', () => {
  const bars = m.planBars({ grams: 30000, pickups: 8, pieces: 0, usedGrams: 18000, usedPickups: 5, usedPieces: 0 })
  assert.deepEqual(bars.map(({ name, used, all }) => [name, used, all]), [['Washing', 18, 30], ['Pickups', 5, 8]])
})

test('an order says the time that matters now', () => {
  const order = { createdAt: '2026-12-29T05:00:00.000Z', dueAt: '2026-12-31T12:30:00.000Z', kind: 'collect', origin: 'app', startAt: '2026-12-30T04:30:00.000Z' }
  const say = (change) => m.whenText({ ...order, ...change }, '2026-12-29')
  assert.equal(say({ status: 'accepted' }), 'Pickup Tomorrow, 10 am – 12 pm')
  assert.equal(say({ kind: 'visit', status: 'confirmed' }), 'Visit Tomorrow, 10 am – 12 pm')
  assert.equal(say({ status: 'processing' }), 'Ready Thu, 31 Dec, 6 pm – 8 pm')
  assert.equal(say({ status: 'delivered' }), 'Check your items')
  assert.equal(say({ status: 'cancelled' }), 'Ordered Today')
  assert.deepEqual(['08:00', '12:30', '20:00', '00:00'].map(m.clockText), ['8 am', '12:30 pm', '8 pm', '12 am'])
})

test('a planned return counts more than the promise', () => {
  const order = { dueAt: '2026-12-31T12:30:00.000Z', firstDueAt: '2026-12-31T12:30:00.000Z', kind: 'collect', pickupBy: 'infinity', startAt: '2026-12-30T04:30:00.000Z', status: 'accepted', tasks: [] }
  const back = (more) => ({ by: 'infinity', leg: 'return', status: 'open', windowAt: '2026-12-29T10:30:00.000Z', ...more })
  const today = '2026-12-29'
  assert.deepEqual(m.timesOf(order, today), ['Pickup: Tomorrow, 10 am – 12 pm', 'Back by: Thu, 31 Dec, 6 pm – 8 pm'])
  assert.deepEqual(m.timesOf({ ...order, status: 'ready', tasks: [back()] }, today), ['Comes back: Today, 4 pm – 6 pm'])
  assert.deepEqual(m.timesOf({ ...order, status: 'ready', tasks: [back({ by: 'counter' })] }, today), ['Back by: Thu, 31 Dec, 6 pm – 8 pm'])
  assert.deepEqual(m.timesOf({ ...order, dueAt: '2027-01-01T12:30:00.000Z', status: 'processing' }, today), ['Back by: Fri, 1 Jan, 6 pm – 8 pm (first Thu, 31 Dec, 6 pm – 8 pm)'])
  assert.deepEqual(m.timesOf({ ...order, kind: 'visit', status: 'arrived' }, today), [])
})

test('the whole basket shows beside the words on every phone', () => {
  for (const [width, words] of [[248, 190], [288, 190], [328, 185], [361, 180], [398, 170], [568, 170], [728, 170], [900, 170]]) {
    const height = Math.max(words, m.heroHeight(width))
    const { left, top, width: wide, height: high } = m.heroPlace(width, height)
    assert.ok(left <= 0 && top <= 0, `${width}: a gap at the edge`)
    assert.deepEqual([left + wide, top + high], [width, height])
    // In the picture the basket begins at 868 of 1332, and the shirt at 327 of 692.
    assert.ok(left + (868 / 1332) * wide >= width * 0.44, `${width}: the basket is under the words`)
    assert.ok(top + (320 / 692) * high >= 0, `${width}: the shirt is cut`)
  }
  assert.deepEqual([360, 600, 800].map((width) => m.columnsFor(width)), [{ shops: 1, tiles: 4 }, { shops: 1, tiles: 8 }, { shops: 2, tiles: 8 }])
})

test('the first page says what a running order does', () => {
  const order = { dueAt: '2026-12-29T11:30:00.000Z', duePaise: 0, isLate: false, kind: 'collect', startAt: '2026-12-30T04:30:00.000Z', title: 'Washing & Folding, Dry Cleaning' }
  const say = (change) => m.liveText({ ...order, ...change }, '2026-12-29')
  assert.deepEqual(say({ status: 'processing' }), { action: 'Track', body: 'Delivery Today, 5 pm – 7 pm', title: 'Washing in progress' })
  assert.deepEqual(say({ status: 'accepted' }), { action: 'Track', body: 'Pickup Tomorrow, 10 am – 12 pm', title: 'Pickup booked' })
  assert.equal(say({ status: 'awaiting_approval' }).action, 'Review')
  assert.match(say({ isLate: true, status: 'ready' }).body, /^Was due/)
})

test('services that shops here offer come first', () => {
  const all = ['dry_cleaning', 'steam_ironing', 'wash_fold', 'shoe_cleaning', 'tailoring']
  assert.deepEqual(m.servicesHere(undefined, all, 4), ['wash_fold', 'dry_cleaning', 'steam_ironing', 'shoe_cleaning'])
  assert.deepEqual(m.servicesHere([{ services: ['tailoring', 'subscription'] }], all, 2), ['tailoring', 'wash_fold'])
})
