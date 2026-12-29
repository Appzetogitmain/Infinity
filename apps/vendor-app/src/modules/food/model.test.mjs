import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const closed = { Monday: [], Tuesday: [], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [] }
const at = (day, hour = 10) => new Date(2026, 11, day, hour).toISOString()
const order = (status, day, more = {}) => ({
  bill: { itemsPaise: 10000 },
  createdAt: at(day),
  events: [],
  lines: [],
  paymentMethod: 'cash',
  restaurantPaise: status === 'delivered' ? 9000 : null,
  status,
  ...more,
})

test('a takeaway ends at the counter', () => {
  const ready = m.moved({ events: [], isTakeaway: true, next: [], status: 'preparing' }, 'ready_for_pickup', undefined, at(24))
  assert.deepEqual(m.actionsFor(ready), ['delivered'])
  assert.equal(m.actions.delivered, 'Order delivered')
  assert.deepEqual(m.actionsFor(m.moved({ ...ready, isTakeaway: false }, 'ready_for_pickup', undefined, at(24))), [])
  assert.deepEqual(m.timelineOf(true).map(([stage]) => stage), ['new', 'preparing', 'ready', 'delivered'])
  assert.equal(m.timelineOf(false).length, 5)
  assert.match(m.handOverQuestion({ bill: { totalPaise: 22180 }, paymentStatus: 'due' }), /₹221.80 in cash/)
  assert.match(m.handOverQuestion({ bill: { totalPaise: 22180 }, paymentStatus: 'paid' }), /already paid/)
})

test('prices are read and shown in rupees', () => {
  assert.equal(m.toPaise('120'), 12000)
  assert.equal(m.toPaise(' 19.99 '), 1999)
  assert.equal(m.toPaise('0'), 0)
  for (const wrong of ['', 'abc', '-5', '1.234', '1,200', '1e3']) assert.equal(m.toPaise(wrong), undefined, wrong)
  assert.equal(m.toPaise(m.inForm(12050)), 12050)
  assert.equal(m.rupees(12345678), '₹1,23,456.78')
  assert.equal(m.toCount(' 12 '), 12)
  assert.equal(m.toCount('0', 1), undefined)
  for (const wrong of ['', '1.5', '-1', 'ten', '1000']) assert.equal(m.toCount(wrong), undefined, wrong)
})

test('opening hours survive the form', () => {
  const hours = { Monday: [{ open: '09:00', close: '15:00' }, { open: '18:00', close: '23:00' }], Sunday: [{ open: '10:00', close: '14:00' }] }
  const form = m.hoursToForm(hours)
  assert.deepEqual(form.Monday, hours.Monday)
  assert.deepEqual(form.Tuesday, [])
  assert.deepEqual(m.formToHours(form), { hours })
  assert.deepEqual(m.formToHours(closed), { hours: {} })
  assert.equal(m.hoursSummary(hours), '9:00 am – 3:00 pm · 2 days open')
  assert.equal(m.hoursSummary({}), 'Always open')
})

test('opening hours name the first day with a wrong time', () => {
  assert.deepEqual(m.formToHours({ ...closed, Tuesday: [{ open: '9:00', close: '17:00' }] }), { wrong: 'Tuesday' })
  assert.deepEqual(m.formToHours({ ...closed, Sunday: [{ open: '09:00', close: '25:00' }] }), { wrong: 'Sunday' })
  assert.deepEqual(m.formToHours({ ...closed, Friday: [{ open: '09:00', close: '09:00' }] }), { wrong: 'Friday' })
  assert.equal(m.maskTime('0930'), '09:30')
  assert.equal(m.maskTime('9'), '9')
  assert.equal(m.isOvernight({ open: '18:00', close: '02:00' }), true)
  assert.equal(m.isOvernight({ open: '09:00', close: '22:00' }), false)
  assert.equal(m.isOvernight({ open: '18:00', close: '' }), false)
})

test('a day that opens starts with the times of the day before, and one day can be copied to all', () => {
  const form = { ...closed, Monday: [{ open: '10:00', close: '23:00' }] }
  assert.deepEqual(m.firstSlots(form, 'Wednesday'), form.Monday)
  assert.deepEqual(m.firstSlots(closed, 'Monday'), [{ open: '09:00', close: '22:00' }])
  const copied = m.copyDay(form, 'Monday')
  assert.deepEqual(copied.Sunday, form.Monday)
  assert.notEqual(copied.Sunday[0], form.Monday[0])
})

test('closed days are read as real days of the calendar', () => {
  assert.equal(m.maskDate('20261231'), '2026-12-31')
  assert.equal(m.maskDate('2026-1'), '2026-1')
  assert.equal(m.dayKey(new Date(2026, 0, 5)), '2026-01-05')
  assert.equal(m.showDay('2026-12-31'), 'Thu, 31 Dec 2026')
  for (const wrong of ['2026-02-30', '2026-13-01', '31-12-2026', '']) assert.equal(m.readDay(wrong), undefined, wrong)
})

test('the kitchen gets a button only for its own steps', () => {
  assert.deepEqual(m.actionsFor({ next: ['cancelled_by_restaurant', 'confirmed'] }), ['confirmed'])
  assert.deepEqual(m.actionsFor({ next: ['ready_for_pickup', 'preparing'] }), ['preparing', 'ready_for_pickup'])
  assert.deepEqual(m.actionsFor({ next: [] }), [])
})

test('an order shown early offers what the kitchen may do next', () => {
  const next = m.moved({ events: [], next: ['confirmed'], status: 'created' }, 'confirmed', undefined, at(24))
  assert.equal(next.status, 'confirmed')
  assert.deepEqual(next.next, ['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'])
  assert.deepEqual(next.events, [{ at: at(24), reason: null, status: 'confirmed' }])
  assert.deepEqual(m.moved(next, 'cancelled_by_restaurant', 'Closing', at(24)).next, [])
})

test('every status has a stage and a tab', () => {
  assert.equal(m.stageOf('reached_drop'), 'out')
  assert.equal(m.stageOf('cancelled_by_customer'), 'cancelled')
  assert.equal(m.tabOf('created'), 'new')
  assert.equal(m.tabOf('confirmed'), 'preparing')
  assert.equal(m.tabOf('reached_pickup'), 'ready')
  for (const done of ['picked_up', 'delivered', 'cancelled_by_admin']) assert.equal(m.tabOf(done), 'past')
})

test('the fresh copy of an order wins, newest first', () => {
  const fresh = [{ createdAt: at(24), id: 'b', status: 'confirmed' }]
  const older = [{ createdAt: at(24), id: 'b', status: 'created' }, { createdAt: at(23), id: 'a', status: 'delivered' }, { createdAt: at(25), id: 'c', status: 'created' }]
  assert.deepEqual(m.mergeOrders(fresh, older).map(({ id, status }) => `${id}:${status}`), ['c:created', 'b:confirmed', 'a:delivered'])
})

test('today counts only orders of today, and money only when delivered', () => {
  const now = new Date(2026, 11, 24, 15)
  const list = [order('created', 24), order('delivered', 24), order('cancelled_by_admin', 24), order('delivered', 23)]
  assert.deepEqual(m.today(list, now), { completed: 1, earnedPaise: 9000, orders: 2, salesPaise: 10000 })
  assert.equal(m.inLastDays(list, 1, now).length, 3)
  assert.equal(m.inLastDays(list, 2, now).length, 4)
})

test('days are listed oldest first and leave cancelled orders out', () => {
  const now = new Date(2026, 11, 24, 15)
  const days = m.byDay([order('delivered', 24), order('preparing', 24), order('cancelled_by_customer', 24), order('delivered', 22), order('delivered', 10)], 7, now)
  assert.equal(days.length, 7)
  assert.deepEqual(days.at(-1), { earnedPaise: 9000, key: days.at(-1).key, label: 'Thu', orders: 2, salesPaise: 10000 })
  assert.equal(days.at(-3).orders, 1)
  assert.equal(days.reduce((sum, day) => sum + day.orders, 0), 3)
  assert.equal(m.byDay([], 30, now)[0].label, '25 Nov')
})

test('best sellers count delivered dishes with their add-ons', () => {
  const line = (itemId, name, quantity, pricePaise, addons = []) => ({ addons, itemId, name, pricePaise, quantity })
  const list = [
    order('delivered', 24, { lines: [line('a', 'Biryani', 2, 20000, [{ pricePaise: 3000, quantity: 1 }]), line('b', 'Raita', 1, 4000)] }),
    order('delivered', 23, { lines: [line('b', 'Raita', 3, 4000)] }),
    order('cancelled_by_restaurant', 24, { lines: [line('a', 'Biryani', 9, 20000)] }),
  ]
  assert.deepEqual(m.topDishes(list), [{ name: 'Raita', quantity: 4, salesPaise: 16000 }, { name: 'Biryani', quantity: 2, salesPaise: 46000 }])
  assert.deepEqual(m.topDishes(list, 1).map((dish) => dish.name), ['Raita'])
})

test('rates are counted from what happened to the orders', () => {
  const steps = (...states) => states.map((status, i) => ({ at: new Date(2026, 11, 24, 10, i * 20).toISOString(), reason: null, status }))
  const list = [
    order('delivered', 24, { events: steps('created', 'confirmed', 'ready_for_pickup', 'delivered') }),
    order('cancelled_by_restaurant', 24, { events: steps('created', 'cancelled_by_restaurant') }),
    order('cancelled_by_customer', 24, { events: steps('created', 'cancelled_by_customer') }),
    order('created', 24, { events: steps('created') }),
  ]
  const sum = m.summarize(list)
  assert.equal(sum.received, 4)
  assert.equal(sum.delivered, 1)
  assert.equal(sum.acceptRate, 50)
  assert.equal(sum.cancelRate, 50)
  assert.equal(sum.prepMinutes, 20)
  assert.equal(sum.cancelledByYou, 1)
  assert.equal(sum.cancelledByCustomer, 1)
  assert.equal(sum.averagePaise, 10000)
  assert.equal(m.summarize([]).acceptRate, null)
  assert.deepEqual(m.payments(list), [{ method: 'cash', orders: 2, percent: 100 }])
  assert.deepEqual(m.busyHours(list).map(({ hour, orders }) => [hour, orders]), [[10, 2]])
  assert.deepEqual(m.starCounts([{ rating: 5 }, { rating: 5 }, { rating: 2 }]).map(({ count }) => count), [2, 0, 0, 1, 0])
})

test('a dish shows its price, its discount and what the admin said', () => {
  assert.equal(m.priceOf({ pricePaise: 12000, variants: [] }), '₹120')
  assert.equal(m.priceOf({ pricePaise: 9000, variants: [{ pricePaise: 16000 }, { pricePaise: 9000 }] }), 'From ₹90')
  assert.equal(m.percentOff({ mrpPaise: 10000, pricePaise: 8000 }), 20)
  assert.equal(m.percentOff({ mrpPaise: 0, pricePaise: 8000 }), 0)
  const item = { approvalStatus: 'approved', pendingEdit: null, rejectionReason: '' }
  assert.equal(m.approvalOf(item), undefined)
  assert.deepEqual(m.approvalOf({ ...item, approvalStatus: 'pending' }), { label: 'Waiting for approval', tone: 'warning' })
  assert.deepEqual(m.approvalOf({ ...item, approvalStatus: 'rejected', rejectionReason: 'Blurry photo' }), { label: 'Rejected: Blurry photo', tone: 'danger' })
  assert.equal(m.approvalOf({ ...item, pendingEdit: { name: 'New' } }).tone, 'warning')
  assert.equal(m.approvalOf({ ...item, rejectionReason: 'Price too high' }).label, 'Your change was rejected: Price too high')
})

test('the menu is filtered by stock, diet, approval and words', () => {
  const dish = { approvalStatus: 'approved', description: 'With butter', foodType: 'veg', isAvailable: true, name: 'Paneer Tikka', pendingEdit: null, rejectionReason: '' }
  assert.equal(m.inFilter(dish, 'all'), true)
  assert.equal(m.inFilter(dish, 'in'), true)
  assert.equal(m.inFilter(dish, 'out'), false)
  assert.equal(m.inFilter(dish, 'veg'), true)
  assert.equal(m.inFilter({ ...dish, foodType: 'egg' }, 'non_veg'), true)
  assert.equal(m.inFilter(dish, 'waiting'), false)
  assert.equal(m.inFilter({ ...dish, pendingEdit: {} }, 'waiting'), true)
  assert.equal(m.matches(dish, 'tikka paneer'), true)
  assert.equal(m.matches(dish, 'butter'), true)
  assert.equal(m.matches(dish, 'chicken'), false)
  assert.equal(m.matches(dish, ''), true)
  assert.deepEqual(m.flip(['a', 'b'], 'a'), ['b'])
  assert.deepEqual(m.flip(['a'], 'b'), ['a', 'b'])
})
