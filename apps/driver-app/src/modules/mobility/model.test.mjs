import assert from 'node:assert/strict'
import test from 'node:test'
import { describe, isUnpaid, nextStep, secondsLeft, targetOf, wayTo } from './model.ts'

const ride = (data) => ({
  cancelReason: '',
  customer: { name: 'Asha', phone: '9000000021' },
  drop: { address: 'Vijay Nagar', latitude: 22.75, longitude: 75.89 },
  paymentMethod: 'cash',
  paymentStatus: 'pending',
  pickup: { address: 'Rajwada', latitude: 22.71, longitude: 75.85 },
  service: 'ride',
  status: 'accepted',
  ...data,
})

test('the steps of a ride follow each other', () => {
  const steps = ['accepted', 'arriving', 'started', 'arrived', 'completed', 'cancelled'].map((status) =>
    nextStep(ride({ status }))
  )
  assert.deepEqual(
    steps.map((step) => step?.to),
    ['arriving', 'started', 'arrived', 'completed', undefined, undefined]
  )
  assert.deepEqual(steps.slice(0, 4).map((step) => step.needsCode), [false, true, false, false])
})

test('a parcel also needs the code of the receiver', () => {
  assert.equal(nextStep(ride({ service: 'parcel', status: 'arrived' })).needsCode, true)
})

test('the way leads to the pickup first, then to the drop', () => {
  assert.equal(targetOf(ride({})).address, 'Rajwada')
  assert.equal(targetOf(ride({ status: 'started' })).address, 'Vijay Nagar')
  assert.match(wayTo(ride({}).pickup), /destination=22\.71,75\.85/)
})

test('a finished trip says how the money comes', () => {
  const done = (data) => ride({ status: 'completed', ...data })
  assert.equal(describe(done({ paymentStatus: 'paid' })).title, 'Collect the cash')
  assert.equal(describe(done({ paymentMethod: 'online' })).title, 'Waiting for the payment')
  assert.equal(describe(done({ paymentMethod: 'online', paymentStatus: 'paid' })).title, 'Paid online')
  assert.equal(isUnpaid(ride({ paymentMethod: 'online' })), false)
})

test('the time left never goes below zero', () => {
  const now = Date.now()
  assert.equal(secondsLeft(new Date(now + 12_300).toISOString(), now), 13)
  assert.equal(secondsLeft(new Date(now - 5_000).toISOString(), now), 0)
})
