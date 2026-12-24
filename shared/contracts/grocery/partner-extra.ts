import { z } from 'zod'

/** Contracts for adding many products at once to a seller's own store (M03). Money is whole paise. */

/** The most products one request, and one pasted list, can hold. */
export const BULK_ROWS = 200

/* ---------- The request ---------- */

/**
 * One product as it is sent. Only the kind of each value is checked here. The server then checks every row
 * by the rules of a single product, so a wrong row is refused by itself and the others are still added.
 */
export const bulkRowSchema = z.object({
  name: z.string(),
  brand: z.string().optional(),
  /** The name of a shared category. "Main > Sub" when two categories have the same name. */
  category: z.string(),
  description: z.string().optional(),
  /** A full https link. */
  image: z.string().optional(),
  packs: z.array(
    z.object({
      label: z.string(),
      pricePaise: z.number(),
      /** 0 or left out is no MRP to show. */
      mrpPaise: z.number().optional(),
      /** Null or left out is not counted. */
      stock: z.number().nullable().optional(),
    })
  ),
})
export type BulkRow = z.infer<typeof bulkRowSchema>
export type BulkPack = BulkRow['packs'][number]

export const bulkProductsSchema = z.object({
  /** True only checks the rows: nothing is created. */
  check: z.boolean().default(false),
  rows: z
    .array(z.unknown())
    .min(1, 'Send at least one product.')
    .max(BULK_ROWS, `Send at most ${BULK_ROWS} products at once.`),
})
export type BulkProducts = z.infer<typeof bulkProductsSchema>

/* ---------- The answer ---------- */

export const bulkRowResultSchema = z.object({
  /** The place of the row in the request, from 0. */
  row: z.number().int(),
  name: z.string(),
  /** `valid` is the answer of a check: the row can be added, and was not. */
  status: z.enum(['created', 'valid', 'refused']),
  /** Why it was refused, in words that can be shown. Empty otherwise. */
  problem: z.string(),
  /** Only for a created row. */
  productId: z.uuid().nullable(),
})
export type BulkRowResult = z.infer<typeof bulkRowResultSchema>

export const bulkResultSchema = z.object({
  check: z.boolean(),
  created: z.number().int(),
  valid: z.number().int(),
  refused: z.number().int(),
  /** One for every row sent, in the same order. */
  rows: z.array(bulkRowResultSchema),
})
export type BulkResult = z.infer<typeof bulkResultSchema>

/* ---------- A pasted list ---------- */

/**
 * How a seller writes products as text, one on each line. The MRP and the stock can be left out.
 * A line that starts with + is one more pack size of the product above it: + pack size | price | MRP | stock
 * Cells copied from a spreadsheet, which have tabs between them, are read the same way.
 */
export const PASTE_FORMAT = 'name | category | pack size | price | MRP | stock'
export const PASTE_MORE = '+ pack size | price | MRP | stock'

/**
 * "120.50" → 12050. The digits are read as they are written, so a price is never worked out with fractions.
 * Undefined when it is not an amount in rupees with at most two decimals.
 */
export function paiseOf(text: string) {
  const found = /^(?:₹|rs\.?)?\s*(\d{1,7})(?:\.(\d{1,2}))?$/i.exec(text.trim())
  if (!found) return undefined
  const [, rupees = '0', paise = ''] = found
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'))
}

/** One product of a pasted list. */
export type PastedProduct = {
  /** The line of the text it starts on, from 1. */
  line: number
  name: string
  category: string
  packs: BulkPack[]
  /** What is wrong with how it is written. Empty when it can be sent. */
  problem: string
}

/** "a | b" and cells with tabs between them. Empty cells at the end are left out. */
function cellsOf(line: string) {
  const cells = (line.includes('|') ? line.split('|') : line.split('\t')).map((cell) => cell.trim())
  while (cells.length && cells.at(-1) === '') cells.pop()
  return cells
}

const PRICE_HELP = 'Write it like 120 or 120.50.'

/** pack size | price | MRP | stock. Answers with the problem when it cannot be read. */
function packOf(cells: string[]): BulkPack | string {
  const [label = '', price = '', mrp = '', stock = ''] = cells
  if (cells.length > 4) return 'There are too many parts. A pack size has a name, a price, an MRP and a stock.'
  if (label === '') return 'Enter the pack size, such as 500 g.'
  if (price === '') return 'Enter the price.'
  const pricePaise = paiseOf(price)
  if (pricePaise === undefined) return `"${price}" is not a price. ${PRICE_HELP}`
  const mrpPaise = mrp === '' ? 0 : paiseOf(mrp)
  if (mrpPaise === undefined) return `"${mrp}" is not an MRP. ${PRICE_HELP} Leave it empty when there is none.`
  if (stock !== '' && !/^\d{1,6}$/.test(stock)) {
    return `"${stock}" is not a stock count. Write a whole number, or leave it empty when you do not count it.`
  }
  return { label, pricePaise, mrpPaise, stock: stock === '' ? null : Number(stock) }
}

/**
 * Reads a pasted list. Empty lines, lines that start with # and a first line with the column names are skipped.
 * Only the writing is checked here: the server checks the rules, such as the category and a name used twice.
 */
export function readPasted(text: string): PastedProduct[] {
  const products: PastedProduct[] = []
  let last: PastedProduct | undefined

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1
    const clean = raw.trim()
    if (clean === '' || clean.startsWith('#')) return

    if (clean.startsWith('+')) {
      if (!last) {
        products.push({ line, name: '', category: '', packs: [], problem: 'A line that starts with + needs a product on a line above it.' })
        return
      }
      // "+ | 1 kg" and a + in a cell of its own, as in a spreadsheet, are the same as "+ 1 kg".
      const pack = packOf(cellsOf(clean.slice(1).replace(/^\s*[|\t]?/, '')))
      if (typeof pack !== 'string') last.packs.push(pack)
      // The first problem of a product is the one shown.
      else if (last.problem === '') last.problem = `Line ${line}: ${pack}`
      return
    }

    const cells = cellsOf(clean)
    const [name = '', category = ''] = cells
    if (name.toLowerCase() === 'name' && category.toLowerCase() === 'category') return
    last = { line, name, category, packs: [], problem: '' }
    products.push(last)
    if (cells.length < 4) last.problem = `Write it as: ${PASTE_FORMAT}. The MRP and the stock can be left out.`
    else if (cells.length > 6) last.problem = `There are too many parts. Write it as: ${PASTE_FORMAT}.`
    else if (name === '') last.problem = 'Enter the product name.'
    else if (category === '') last.problem = 'Enter the category.'
    if (last.problem !== '') return
    const pack = packOf(cells.slice(2))
    if (typeof pack === 'string') last.problem = pack
    else last.packs.push(pack)
  })

  // What does not fit in one request is said here, so that the seller knows which products are left.
  let fine = 0
  for (const product of products) {
    if (product.problem !== '') continue
    fine++
    if (fine > BULK_ROWS) product.problem = `Only ${BULK_ROWS} products can be added at once. Add this one with your next list.`
  }
  return products
}

/**
 * The lines of the products that `keep` chooses, as they were written. After an upload these are the products
 * that were not added, so the seller corrects them and does not paste the whole list again.
 * `products` must be what `readPasted` read from this text.
 */
export function linesOf(text: string, products: PastedProduct[], keep: (product: PastedProduct) => boolean) {
  const lines = text.split(/\r?\n/)
  return products
    .flatMap((product, index) => {
      if (!keep(product)) return []
      // A product runs up to the line the next one starts on, with its + lines.
      const end = products[index + 1]?.line ?? lines.length + 1
      return lines.slice(product.line - 1, end - 1).filter((line) => line.trim() !== '')
    })
    .join('\n')
}

/** What is sent for a product that was read without a problem. */
export const toBulkRow = ({ name, category, packs }: PastedProduct): BulkRow => ({ name, category, packs })
