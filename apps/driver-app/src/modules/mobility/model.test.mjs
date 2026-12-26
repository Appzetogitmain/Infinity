import assert from 'node:assert/strict'
import test from 'node:test'
import { describe, isLater, isUnpaid, newId, nextStep, partsDone, secondsLeft, specialsOf, targetOf, wayTo } from './model.ts'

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
  assert.match(wayTo('car', ride({}).pickup), /destination=22\.71,75\.85&travelmode=driving$/)
  assert.match(wayTo('bike', ride({}).pickup), /travelmode=two-wheeler$/)
})

test('a finished trip says how the money comes', () => {
  const done = (data) => ride({ status: 'completed', ...data })
  assert.equal(describe(done({ paymentStatus: 'paid' })).title, 'Trip finished')
  assert.equal(describe(done({ paymentMethod: 'online' })).title, 'Waiting for the payment')
  assert.equal(describe(done({ paymentMethod: 'online', paymentStatus: 'paid' })).title, 'Paid online')
  assert.equal(isUnpaid(ride({ paymentMethod: 'online' })), false)
})

test('the time left never goes below zero', () => {
  const now = Date.now()
  assert.equal(secondsLeft(new Date(now + 12_300).toISOString(), now), 13)
  assert.equal(secondsLeft(new Date(now - 5_000).toISOString(), now), 0)
})

test('the way of a trip with stops passes all of them', () => {
  const { drop, pickup } = ride({})
  assert.match(decodeURIComponent(wayTo('car', drop, [pickup])), /destination=22\.75,75\.89.*waypoints=22\.71,75\.85$/)
  assert.doesNotMatch(wayTo('car', drop), /waypoints/)
})

test('the parts of a trip fill one after another', () => {
  assert.deepEqual(['accepted', 'arriving', 'started', 'arrived', 'cancelled'].map((status) => partsDone({ status })), [1, 2, 3, 4, 0])
})

test('an offer names what is special about it', () => {
  const plain = { outstation: null, parcel: null, stops: [] }
  assert.deepEqual(specialsOf(plain), [])
  assert.deepEqual(specialsOf({ ...plain, outstation: { days: 2, passengers: 3, returnAt: null }, stops: [{}] }), [
    '1 stop on the way',
    'One way, you come back alone',
    '3 people',
  ])
  assert.deepEqual(specialsOf({ ...plain, parcel: { goods: 'Documents', payer: 'receiver', weight: '' } }), ['Documents', 'The receiver pays'])
})

test('only a ride booked ahead shows its pickup time', () => {
  const createdAt = '2026-12-25T10:00:00.000Z'
  assert.equal(isLater({ createdAt, scheduledFor: createdAt }), false)
  assert.equal(isLater({ createdAt, scheduledFor: '2026-12-25T12:00:00.000Z' }), true)
})

test('a message id is a UUID, as the server asks', () => {
  assert.match(newId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})
