import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as m from './model.ts'

const scan = (id, about, quantity = 1) => ({ about, body: {}, id, label: id, path: '/', quantity })

test('the number of a scan has the form the server asks for', () => {
  const form = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  for (const value of [0, 0.5, 0.999999]) assert.match(m.newId(() => value), form)
  assert.notEqual(m.newId(), m.newId())
})

test('scans go out in order, and wait when the connection fails', async () => {
  const queue = [scan('a', 'x'), scan('b', 'x'), scan('c', 'x')]
  const answered = []
  const answers = { a: 'done', b: { refused: 'Wrong bin' }, c: 'later' }
  assert.equal(await m.sendAll(queue, async ({ id }) => answers[id], async ({ id }, refused) => answered.push([id, refused])), false)
  assert.deepEqual(answered, [['a', undefined], ['b', 'Wrong bin']])
  assert.equal(await m.sendAll([queue[0]], async () => 'done', async () => {}), true)
})

test('what is scanned but not sent is taken off the list', () => {
  const list = { lines: [{ allocationId: 'l1', picked: 1, quantity: 5 }, { allocationId: 'l2', picked: 0, quantity: 2 }] }
  assert.deepEqual(m.toPick(list, [scan('a', 'l1', 3), scan('b', 'l2', 2)]).map(({ allocationId, left }) => [allocationId, left]), [['l1', 1]])
  const inbound = { counted: [{ damaged: 1, damagedPlaced: 0, good: 4, goodPlaced: 1, id: 'c1' }] }
  assert.deepEqual(m.toPlace(inbound, [scan('a', 'c1:good', 3)]).map(({ state, left }) => [state, left]), [['damaged', 1]])
})

test('a parcel takes only what the order has', () => {
  const lines = [{ barcode: '8901', quantity: 2, sku: 'TEA' }, { barcode: '', quantity: 1, sku: 'CUP' }]
  let boxes = [m.newBox()]
  for (const code of ['8901', 'tea', 'CUP']) boxes = m.putIn(boxes, lines, code).boxes
  assert.deepEqual(boxes[0].items, { CUP: 1, TEA: 2 })
  assert.match(m.putIn(boxes, lines, 'TEA').problem, /all 2/)
  assert.match(m.putIn(boxes, lines, 'MUG').problem, /does not belong/)
  assert.match(m.putIn(boxes, lines, '').problem, /does not belong/)
  assert.equal(m.isPacked(boxes, lines), false)
  assert.equal(m.isPacked([{ ...boxes[0], box: 'M', kg: '1.2' }], lines), true)
})

test('weights, counts and days are read from what is typed', () => {
  assert.deepEqual(['2.5', '0,250', '3', '', 'x', '1.2345'].map(m.toGrams), [2500, 250, 3000, 0, 0, 0])
  assert.deepEqual(['12', '0', '-1', '1.5'].map(m.toCount), [12, 0, 0, 0])
  assert.equal(m.maskDay('31122027'), '31-12-2027')
  assert.equal(m.toDay('31-12-2027'), '2027-12-31')
  assert.equal(m.toDay('31-02-2027'), undefined)
  assert.equal(m.showDay('2027-12-31'), '31-12-2027')
})
