import { importColumns, orderInputSchema, WEIGHT_TOLERANCE, type OrderInput } from '@contracts/warehousing'

/** The rules of the warehouse that need no database. */

/* ---------- Which stock an order gets ---------- */

export type Need = { lineId: string; productId: string; quantity: number }
/** Stock that may be promised: good, not blocked, not expired. */
export type Free = { stockId: string; batchId: string; warehouseId: string; productId: string; bin: string; expiresOn: string | null; free: number }
export type Pick = { lineId: string; stockId: string; batchId: string; quantity: number }

/** Earliest expiry first, then the order of the bins. */
const firstOut = (a: Free, b: Free) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') || a.bin.localeCompare(b.bin)

/** The picks for everything that is needed from this stock, or undefined when it is not enough. */
export function picksFrom(needs: readonly Need[], stock: readonly Free[]): Pick[] | undefined {
  const picks: Pick[] = []
  for (const { lineId, productId, quantity } of needs) {
    let open = quantity
    for (const { stockId, batchId, free } of stock.filter((one) => one.productId === productId && one.free > 0).sort(firstOut)) {
      if (!open) break
      const taken = Math.min(open, free)
      picks.push({ lineId, stockId, batchId, quantity: taken })
      open -= taken
    }
    if (open) return undefined
  }
  return picks
}

/**
 * One warehouse for the whole order: the first in the list that has everything. The list says which one is preferred.
 */
export function chooseWarehouse(needs: readonly Need[], stock: readonly Free[], warehouses: readonly string[]) {
  for (const warehouseId of warehouses) {
    const picks = picksFrom(needs, stock.filter((one) => one.warehouseId === warehouseId))
    if (picks) return { warehouseId, picks }
  }
  return undefined
}

/**
 * What each warehouse can send when none has everything: the preferred one gives all it can. Undefined when even together
 * it is not enough. Only for orders whose seller allows several parcels from several places.
 */
export function splitOver(needs: readonly Need[], stock: readonly Free[], warehouses: readonly string[]) {
  const open = new Map(needs.map(({ lineId, quantity }) => [lineId, quantity]))
  const parts = warehouses.map((warehouseId) => ({
    warehouseId,
    lines: needs.flatMap(({ lineId, productId }) => {
      const here = stock.filter((one) => one.warehouseId === warehouseId && one.productId === productId).reduce((sum, { free }) => sum + Math.max(0, free), 0)
      const quantity = Math.min(open.get(lineId)!, here)
      open.set(lineId, open.get(lineId)! - quantity)
      return quantity ? [{ lineId, productId, quantity }] : []
    }),
  })).filter(({ lines }) => lines.length)
  return [...open.values()].some(Boolean) ? undefined : parts
}

/** Shares what is there in the proportion of what each one wants. Together never more than there is, and nobody gets more than wanted. */
export function fairShares(wanted: readonly number[], available: number) {
  const total = wanted.reduce((sum, one) => sum + one, 0)
  if (total <= available) return [...wanted]
  const exact = wanted.map((one) => (one * Math.max(0, available)) / total)
  const shares = exact.map(Math.floor)
  // What rounding left over goes to those who lost the most by it.
  const order = exact.map((one, index) => ({ index, lost: one - Math.floor(one) })).sort((a, b) => b.lost - a.lost || a.index - b.index)
  let left = Math.max(0, available) - shares.reduce((sum, one) => sum + one, 0)
  for (const { index } of order) if (left-- > 0) shares[index]!++
  return shares
}

/** The nearest first, as far as the addresses tell: the same PIN code, then the same area, city and state. */
export const nearness = (from: { pincode: string; city: string; state: string }, to: { pincode: string; city: string; state: string }) => {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  if (from.pincode === to.pincode) return 0
  if (from.pincode.slice(0, 3) === to.pincode.slice(0, 3)) return 1
  return same(from.city, to.city) ? 2 : same(from.state, to.state) ? 3 : 4
}

/* ---------- Space ---------- */

export type Reserved = { units: number; from: string; /** Null: open. */ to: string | null }
/** The most units that are taken on any one day of the period. */
export function unitsTaken(reserved: readonly Reserved[], from: string, to: string | null) {
  const during = reserved.filter((one) => (!to || one.from <= to) && (!one.to || one.to >= from))
  // The highest day is always one on which something starts.
  const days = [from, ...during.map((one) => one.from).filter((day) => day > from)]
  return Math.max(0, ...days.map((day) => during.filter((one) => one.from <= day && (!one.to || one.to >= day)).reduce((sum, one) => sum + one.units, 0)))
}

/* ---------- Weight ---------- */

/** False when a weight is far from what the products weigh. Without the weight of every product nobody can tell. */
export function isWeightRight(grams: number, items: readonly { unitGrams: number; quantity: number }[]) {
  if (items.some(({ unitGrams }) => !unitGrams)) return true
  const expected = items.reduce((sum, { unitGrams, quantity }) => sum + unitGrams * quantity, 0)
  // Half a kilo for the box itself.
  return grams >= expected * (1 - WEIGHT_TOLERANCE) && grams <= expected * (1 + WEIGHT_TOLERANCE) + 500
}

/* ---------- Import ---------- */

/** Reads CSV text, with quotes as Excel writes them. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [[]]
  let field = ''
  let isQuoted = false
  const endField = () => {
    rows.at(-1)!.push(field.trim())
    field = ''
  }
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < clean.length; i++) {
    const letter = clean[i]!
    if (isQuoted) {
      if (letter !== '"') field += letter
      else if (clean[i + 1] === '"') {
        field += '"'
        i++
      } else isQuoted = false
    } else if (letter === '"') isQuoted = true
    else if (letter === ',') endField()
    else if (letter === '\n') {
      endField()
      rows.push([])
    } else field += letter
  }
  endField()
  return rows
}

type Column = (typeof importColumns)[number]
export type ImportProblem = { row: number; orderId: string; problem: string }

/** Turns a file into orders. Rows with the same order_id are one order. A wrong row stops only its own order. */
export function readOrders(channel: string, csv: string, skus: ReadonlySet<string>) {
  const [head = [], ...body] = readCsv(csv)
  const names = head.map((name) => name.toLowerCase().replaceAll(' ', '_'))
  const missing = importColumns.filter((name) => !names.includes(name))
  const errors: ImportProblem[] = []
  const orders: { row: number; input: OrderInput }[] = []
  if (missing.length) return { orders, errors: [{ row: 1, orderId: '', problem: `These columns are missing: ${missing.join(', ')}.` }], rows: 0 }

  type Line = { row: number; value: Record<Column, string> }
  const groups = new Map<string, Line[]>()
  let rows = 0
  body.forEach((cells, index) => {
    if (cells.every((cell) => !cell)) return
    rows++
    const row = index + 2
    const value = Object.fromEntries(importColumns.map((name) => [name, cells[names.indexOf(name)] ?? ''])) as Record<Column, string>
    if (!value.order_id) return errors.push({ row, orderId: '', problem: 'The order number is missing.' })
    groups.set(value.order_id, [...(groups.get(value.order_id) ?? []), { row, value }])
  })
  for (const [orderId, lines] of groups) {
    const problems: ImportProblem[] = lines.flatMap(({ row, value }) => [
      ...(skus.has(value.sku.toUpperCase()) ? [] : [{ row, orderId, problem: `The SKU "${value.sku}" is not one of your products.` }]),
      ...(/^\d+$/.test(value.quantity) ? [] : [{ row, orderId, problem: `"${value.quantity}" is not a quantity.` }]),
    ])
    const { row, value: { name, phone, address, city, state, pincode } } = lines[0]!
    if (!problems.length) {
      const read = orderInputSchema.safeParse({
        channel, externalId: orderId, shipTo: { name, phone, address, city, state, pincode }, lines: lines.map(({ value }) => ({ sku: value.sku, quantity: Number(value.quantity) })),
      })
      if (read.success) orders.push({ row, input: read.data })
      else problems.push({ row, orderId, problem: [...new Set(read.error.issues.map(({ message }) => message))].join(' ') })
    }
    errors.push(...problems)
  }
  return { orders, errors: errors.sort((a, b) => a.row - b.row), rows }
}
