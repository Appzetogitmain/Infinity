import assert from 'node:assert/strict'
import { test } from 'node:test'
import { showRupees, toRupees } from './money.ts'

test('reads whole rupees and never turns paise into rupees', () => {
  const cases = {
    500: '500',
    '₹1,500.50': '1500',
    499.5: '499',
    '499.': '499',
    'Rs. 200': '200',
    '₹250.00/-': '250',
    '007': '7',
    0: '',
    '': '',
    abc: '',
    12345678: '123456',
  }
  for (const [text, rupees] of Object.entries(cases)) assert.equal(toRupees(text), rupees, text)
})

test('groups rupees the Indian way', () => {
  for (const shown of ['', '5', '500', '1,500', '15,000', '1,50,000'])
    assert.equal(showRupees(toRupees(shown)), shown)
})
