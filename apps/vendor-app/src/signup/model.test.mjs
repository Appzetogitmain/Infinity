import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canChoose, canOpen, firstScreen, maskDay, myServices, paperState, papersNeeded, shownState, stillNeeded } from './model.ts'

const order = ['restaurant', 'seller', 'healthcare', 'laundry']
const rule = (key, isRequired = true) => ({ key, label: key, hint: '', isRequired })
const lists = { all: [rule('pan')], restaurant: [rule('fssai'), rule('gst', false)], seller: [rule('fssai'), rule('gst', false), rule('shop')] }
const application = (service, status) => ({ service, status })

test('lists running businesses and applications in the order of the app', () => {
  const mine = myServices([application('laundry', 'pending'), application('seller', 'approved')], ['restaurant'], order)
  assert.deepEqual(mine.map(({ service, state }) => [service, state]), [['restaurant', 'running'], ['seller', 'approved'], ['laundry', 'pending']])
})

test('opens only a business that is built and allowed', () => {
  assert.equal(canOpen({ service: 'restaurant', state: 'running' }), true)
  assert.equal(canOpen({ service: 'seller', state: 'approved' }), true)
  assert.equal(canOpen({ service: 'seller', state: 'pending' }), false)
  assert.equal(canOpen({ service: 'healthcare', state: 'approved' }), false)
})

test('opens Fitness while its papers are checked, and does not call it running yet', () => {
  assert.equal(canOpen({ service: 'fitness', state: 'pending' }), true)
  assert.equal(canOpen({ service: 'fitness', state: 'draft' }), false)
  assert.equal(canOpen({ service: 'fitness', state: 'rejected' }), false)
  const [gym] = myServices([application('fitness', 'rejected')], ['fitness'], ['fitness'])
  assert.equal(canOpen(gym), true)
  assert.equal(shownState(gym), 'rejected')
  assert.equal(shownState({ service: 'fitness', state: 'running', application: application('fitness', 'approved') }), 'running')
  assert.equal(shownState({ service: 'fitness', state: 'running' }), 'running')
})

test('lets a partner choose what is not sent, waiting or approved already', () => {
  const mine = myServices([application('seller', 'pending'), application('laundry', 'rejected')], [], order)
  assert.equal(canChoose(mine, 'restaurant'), true)
  assert.equal(canChoose(mine, 'laundry'), true)
  assert.equal(canChoose(mine, 'seller'), false)
})

test('starts with the details, then the services, and shows the list once there is something on it', () => {
  assert.equal(firstScreen(false, []), 'details')
  assert.equal(firstScreen(true, []), 'choose')
  assert.equal(firstScreen(false, [{ service: 'restaurant', state: 'running' }]), 'services')
})

test('asks a paper that two services need only once', () => {
  const asked = papersNeeded(lists, ['restaurant', 'seller'])
  assert.deepEqual(asked.map(({ rule: { key } }) => key), ['pan', 'fssai', 'gst', 'shop'])
  assert.deepEqual(asked.find(({ rule: { key } }) => key === 'fssai').services, ['restaurant', 'seller'])
})

test('counts missing, refused and expired papers as still needed', () => {
  const documents = [
    { key: 'pan', status: 'rejected', expiresOn: null },
    { key: 'fssai', status: 'approved', expiresOn: '2026-01-01' },
    { key: 'shop', status: 'pending', expiresOn: null },
  ]
  const left = stillNeeded(papersNeeded(lists, ['restaurant', 'seller']), documents, '2026-12-26')
  assert.deepEqual(left.map(({ rule: { key } }) => key), ['pan', 'fssai'])
  assert.equal(paperState(undefined, '2026-12-26'), 'missing')
})

test('writes a date while the numbers are typed', () => {
  assert.equal(maskDay('2027'), '2027')
  assert.equal(maskDay('202703'), '2027-03')
  assert.equal(maskDay('2027-03-31'), '2027-03-31')
})
