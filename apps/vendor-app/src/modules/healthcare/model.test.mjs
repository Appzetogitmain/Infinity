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
