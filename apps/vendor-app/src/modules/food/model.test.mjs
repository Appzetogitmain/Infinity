import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const closed = { Monday: '', Tuesday: '', Wednesday: '', Thursday: '', Friday: '', Saturday: '', Sunday: '' }

test('prices are read and shown in rupees', () => {
  assert.equal(m.toPaise('120'), 12000)
  assert.equal(m.toPaise(' 19.99 '), 1999)
  assert.equal(m.toPaise('0'), 0)
  for (const wrong of ['', 'abc', '-5', '1.234', '1,200', '1e3']) assert.equal(m.toPaise(wrong), undefined, wrong)
  assert.equal(m.toPaise(m.inForm(12050)), 12050)
  assert.equal(m.rupees(12345678), '₹1,23,456.78')
})

test('opening hours survive the form', () => {
  const hours = { Monday: [{ open: '09:00', close: '15:00' }, { open: '18:00', close: '23:00' }], Sunday: [{ open: '10:00', close: '14:00' }] }
  const text = m.hoursToText(hours)
  assert.equal(text.Monday, '09:00-15:00, 18:00-23:00')
  assert.equal(text.Tuesday, '')
  assert.deepEqual(m.textToHours(text), { hours })
})

test('opening hours forgive small differences and name the wrong day', () => {
  assert.deepEqual(m.textToHours({ ...closed, Friday: '9:00 to 22:30' }), { hours: { Friday: [{ close: '22:30', open: '09:00' }] } })
  assert.deepEqual(m.textToHours(closed), { hours: {} })
  assert.deepEqual(m.textToHours({ ...closed, Tuesday: '9-5' }), { wrong: 'Tuesday' })
  assert.deepEqual(m.textToHours({ ...closed, Sunday: '09:00-25:00' }), { wrong: 'Sunday' })
})

test('the kitchen gets a button only for its own steps', () => {
  assert.deepEqual(m.actionsFor({ next: ['cancelled_by_restaurant', 'confirmed'] }), ['confirmed'])
  assert.deepEqual(m.actionsFor({ next: ['ready_for_pickup', 'preparing'] }), ['preparing', 'ready_for_pickup'])
  assert.deepEqual(m.actionsFor({ next: [] }), [])
})

test('today counts only orders of today, and sales only when delivered', () => {
  const now = new Date(2026, 11, 24, 15)
  const order = (status, day) => ({ status, createdAt: new Date(2026, 11, day, 10).toISOString(), restaurantPaise: status === 'delivered' ? 9000 : null, bill: { itemsPaise: 10000 } })
  const list = [order('created', 24), order('delivered', 24), order('cancelled_by_admin', 24), order('delivered', 23)]
  assert.deepEqual(m.today(list, now), { completed: 1, earnedPaise: 9000, orders: 2, salesPaise: 10000 })
  assert.equal(m.stageOf('reached_drop'), 'out')
  assert.equal(m.stageOf('cancelled_by_customer'), 'cancelled')
})
