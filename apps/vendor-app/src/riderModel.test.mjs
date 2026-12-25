import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './riderModel.ts'

test('delivery partners can be asked again only while an accepted order has none', () => {
  for (const status of ['confirmed', 'preparing', 'ready_for_pickup']) assert.equal(m.needsRider({ driver: null, status }), true, status)
  for (const status of ['created', 'reached_pickup', 'picked_up', 'reached_drop', 'delivered', 'cancelled_by_admin']) {
    assert.equal(m.needsRider({ driver: null, status }), false, status)
  }
  assert.equal(m.needsRider({ driver: { name: 'Ravi' }, status: 'preparing' }), false)
  assert.equal(m.isUnfinished('picked_up'), true)
  assert.equal(m.isUnfinished('delivered'), false)
  assert.equal(m.isUnfinished('cancelled_by_customer'), false)
})

test('the countdown is 30 seconds from the last time they were asked', () => {
  const asked = Date.parse('2026-12-25T10:00:00.000Z')
  const at = new Date(asked).toISOString()
  const from = m.resendFrom(at, asked)
  assert.equal(m.secondsLeft(from, asked), 30)
  assert.equal(m.secondsLeft(from, asked + 29_500), 1)
  assert.equal(m.secondsLeft(from, asked + 30_000), 0)
  // Opened 20 seconds after they were asked: 10 are left.
  assert.equal(m.secondsLeft(m.resendFrom(at, asked + 20_000), asked + 20_000), 10)
  // A phone five minutes behind still waits 30 seconds at most.
  assert.equal(m.secondsLeft(m.resendFrom(at, asked - 300_000), asked - 270_000), 0)
  assert.equal(m.secondsLeft(m.resendFrom(null, asked), asked), 0)
})
