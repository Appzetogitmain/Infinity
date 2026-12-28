import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const local = (day, hour) => new Date(2026, 11, day, hour).toISOString()
const now = new Date(2026, 11, 28, 15).getTime()
const table = (id, status, payment, day, hour = 20) => ({ id, payment, startsAt: local(day, hour), status })

test('tables are under Today, Upcoming and History', () => {
  const rows = [
    table('a', 'confirmed', 'none', 28), table('b', 'confirmed', 'none', 28, 13), table('c', 'billed', 'due', 28, 12), table('d', 'billed', 'paid', 28, 11),
    table('e', 'confirmed', 'none', 30), table('f', 'confirmed', 'none', 29), table('g', 'cancelled_by_customer', 'none', 29), table('h', 'confirmed', 'none', 27),
  ]
  const ids = (tab) => m.tablesIn(tab, rows, now).map(({ id }) => id).join('')
  assert.deepEqual([ids('today'), ids('upcoming'), ids('history')], ['cba', 'fe', 'gdh'])
  assert.equal(m.tableState({ payment: 'paid', status: 'billed' })[0], 'Paid')
})

test('days are named, and a bill waits for the day of the table', () => {
  const now = new Date(2026, 11, 28, 23).getTime()
  assert.deepEqual([28, 29, 30].map((day) => m.dayName(local(day, 1), now)), ['Today', 'Tomorrow', 'Wed, 30 Dec'])
  assert.deepEqual([27, 28, 29].map((day) => m.canBill(local(day, 1), now)), [true, true, false])
})

test('a bill is the sum of its dishes, with GST', () => {
  const rows = [{ name: ' Paneer ', price: '240' }, { name: 'Naan', price: '40.50' }, m.emptyRow]
  const bill = m.billFrom(rows, 500)
  assert.deepEqual(bill, { foodPaise: 28_050, gstPaise: 1_403, isReady: true, items: [{ name: 'Paneer', pricePaise: 24_000 }, { name: 'Naan', pricePaise: 4_050 }], totalPaise: 29_453 })
  assert.deepEqual([[m.emptyRow], [{ name: 'Naan', price: '' }], [{ name: '', price: '40' }], [{ name: 'Naan', price: '4a' }]].map((wrong) => m.billFrom(wrong, 0).isReady), [false, false, false, false])
  assert.deepEqual(m.rowsOf(bill), [{ name: 'Paneer', price: '240' }, { name: 'Naan', price: '40.5' }])
  assert.deepEqual([m.rowsOf(null), m.rowsOf({ foodPaise: 5_000, items: [] })], [[m.emptyRow], [{ name: 'Food and drinks', price: '50' }]])
})

test('the locked tab has a button only when the owner can ask', () => {
  const button = (access) => m.lockText({ access, rejectReason: 'No seating area' }).button
  assert.deepEqual(['locked', 'requested', 'rejected'].map(button), ['Request for dining', '', 'Request again'])
  assert.equal(m.lockText({ access: 'rejected', rejectReason: 'No seating area' }).text, 'No seating area')
})

test('a chosen time goes there and back, also at noon and midnight', () => {
  const times = ['00:00', '00:30', '09:15', '11:45', '12:00', '12:30', '13:00', '23:45']
  assert.deepEqual(times.map((time) => m.timeOf(m.timeParts(time))), times)
  assert.deepEqual(m.timeParts('00:30'), { half: 'am', hour: '12', minute: '30' })
  assert.deepEqual(m.minutesFor('18:10').map(([minute]) => minute), ['00', '10', '15', '30', '45'])
})

test('the timings say when customers can book, and warn when noon and midnight are mixed up', () => {
  assert.equal(m.bookable('05:00', '12:00'), 'Customers can book from 5:00 am to 12:00 pm.')
  assert.equal(m.bookable('11:00', '00:30'), 'Customers can book from 11:00 am to 12:30 am.')
  assert.equal(m.bookable('', '12:00'), '')
  assert.match(m.mixUp('05:00', '12:00'), /noon. For midnight choose 12:00 am/)
  assert.match(m.mixUp('00:00', '23:00'), /midnight. For noon/)
  assert.equal(m.mixUp('05:00', '00:00'), '')
})

test('the sidebar says what is missing', () => {
  const empty = { about: '', amenities: [], closeTime: '', coverImage: '', foodPhotos: [], menuPhotos: [], openTime: '', placePhotos: [], seats: 0 }
  assert.deepEqual(m.missing(empty), ['timings', 'seats'])
  const full = { ...empty, closeTime: '23:00', coverImage: 'x', menuPhotos: ['a', 'b'], openTime: '11:00', seats: 40 }
  assert.deepEqual(m.missing(full), [])
  assert.equal(m.summaries(full).basics, '11:00 am – 11:00 pm · 40 seats')
  assert.deepEqual([m.summaries(full).photos, m.summaries(full).menu, m.summaries(full).facilities], ['1 photo', '2 pages', 'No facilities yet'])
})
