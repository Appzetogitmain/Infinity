import assert from 'node:assert/strict'
import { test } from 'node:test'
import { qrRows } from './qr.ts'

test('an entry code is the smallest QR code, with its three corners', () => {
  const rows = qrRows('482913')
  assert.equal(rows.length, 21)
  for (const row of rows) assert.equal(row.reduce((sum, { length }) => sum + length, 0), 21)
  // The top edge of the two upper corners, and of the lower one.
  assert.deepEqual(rows[0][0], { dark: true, length: 7 })
  assert.deepEqual(rows[0].at(-1), { dark: true, length: 7 })
  assert.deepEqual(rows[14][0], { dark: true, length: 7 })
  assert.notDeepEqual(qrRows('482914'), rows)
})
