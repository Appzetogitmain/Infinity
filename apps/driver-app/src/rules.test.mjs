import assert from 'node:assert/strict'
import test from 'node:test'
import { fromIsoDate, rules, toIsoDate } from './rules.ts'

test('dates go to the server and back', () => {
  assert.equal(toIsoDate('05/12/2030'), '2030-12-05')
  assert.equal(fromIsoDate('2030-12-05'), '05/12/2030')
  assert.equal(fromIsoDate(null), '')
})

const show = (d) =>
  [d.getDate(), d.getMonth() + 1, d.getFullYear()].map((n) => String(n).padStart(2, '0')).join('/')
const daysFromNow = (days) => show(new Date(new Date().setDate(new Date().getDate() + days)))

const typed = [
  ['phone', '+91 98765 43210', '9876543210'],
  ['phone', '098765 43210', '9876543210'],
  ['phone', '91987', '91987'],
  ['plate', 'mp 09-cz 4412', 'MP09CZ4412'],
  ['licence', 'mp09 2016 0048123', 'MP0920160048123'],
  ['expiry', '12042030', '12/04/2030'],
  ['expiry', '12/0', '12/0'],
]
for (const [rule, text, expected] of typed) {
  test(`${rule} cleans "${text}"`, () => assert.equal(rules[rule].clean(text), expected))
}

const valid = [
  ['phone', '9876543210'],
  ['name', 'Ravi Kumar'],
  ['name', 'रवि कुमार'],
  ['plate', 'MP09CZ4412'],
  ['plate', 'DL1CAB1234'],
  ['plate', '22BH1234AA'],
  ['licence', 'MP0920160048123'],
  ['expiry', daysFromNow(0)],
  ['expiry', daysFromNow(30)],
]
for (const [rule, value] of valid) {
  test(`${rule} accepts "${value}"`, () => assert.equal(rules[rule].error(value), ''))
}

const invalid = [
  ['phone', '1234567890'],
  ['phone', '98765'],
  ['name', '  a '],
  ['plate', 'ABCD'],
  ['licence', 'MP09'],
  ['expiry', '31/02/2040'],
  ['expiry', '12/04'],
  ['expiry', daysFromNow(-1)],
]
for (const [rule, value] of invalid) {
  test(`${rule} refuses "${value}"`, () => assert.notEqual(rules[rule].error(value), ''))
}
