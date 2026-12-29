import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

// The contract is only needed for one small function, so the test gives its own.
const source = readFileSync(new URL('./model.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '')
const contract = 'const unitPriceOf = (p, n) => p.tiers.reduce((now, t) => (n >= t.minQuantity ? t.pricePaise : now), p.pricePaise)\n'
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: 'ESNext', target: 'ES2022' } })
const { bySupplier, dayAfter, quantityProblem, toPaise, withLine } = await import(`data:text/javascript,${encodeURIComponent(contract + outputText)}`)

const item = (id, supplier, pricePaise) => ({ id, moq: 10, pricePaise, stock: 100, supplier: { id: supplier }, tiers: [{ minQuantity: 50, pricePaise: pricePaise - 10 }], unit: 'kg' })

test('a cart has one group for each supplier', () => {
  const lines = withLine(withLine(withLine([], item('a', 'x', 100), 10), item('b', 'y', 200), 50), item('c', 'x', 300), 10)
  assert.deepEqual(bySupplier(lines).map(({ supplier, goodsPaise }) => [supplier.id, goodsPaise]), [['x', 4000], ['y', 9500]])
  assert.equal(withLine(lines, item('a', 'x', 100), 0).length, 2)
})

test('a quantity keeps to the minimum and the stock', () => {
  const product = item('a', 'x', 100)
  assert.equal(quantityProblem(product, 10), '')
  assert.match(quantityProblem(product, 9), /minimum/)
  assert.match(quantityProblem(product, NaN), /minimum/)
  assert.match(quantityProblem(product, 101), /Only 100/)
  assert.match(quantityProblem({ ...product, stock: 5 }, 10), /out of stock/)
})

test('days and amounts', () => {
  assert.equal(dayAfter(1, Date.parse('2027-01-30T20:00:00Z')), '2027-02-01')
  assert.equal(toPaise('1,250.50'), 125050)
  assert.equal(toPaise('12.345'), undefined)
  assert.equal(toPaise(''), undefined)
})
