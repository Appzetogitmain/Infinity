import type { CategoryDto } from '@contracts/grocery'
import { storeProductInputSchema, type StoreProductInput } from '@contracts/grocery/partner'
import { bulkRowSchema, type BulkProducts, type BulkResult, type BulkRowResult } from '@contracts/grocery/partner-extra'
import { db } from '@/config/database'
import { ApiError } from '@/utils/ApiError'
import { browseCategories } from './catalog.service'
import { createProduct } from './partner.service'

/** Adding many products at once to a seller's own store. Every row is one product and is judged by itself. */

/**
 * The same number as in partner.service, which does not export it. It is only used to answer a check:
 * when products are really added, `createProduct` is the one that refuses.
 */
const MAX_PRODUCTS = 2000

/** Names are compared without capitals and extra spaces. */
const key = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * Finds a shared category by its name, or by "Main > Sub". A name alone that is both a main category and a
 * sub-category is the main one. Answers with the problem when there is no such category, or more than one.
 */
export function findCategory(categories: CategoryDto[], written: string): CategoryDto | string {
  const parts = written.split(/[>›]/).map(key)
  const [first = '', second] = parts
  const shown = written.trim()
  if (first === '' || second === '' || parts.length > 2) return 'Enter the category, such as Dairy, or Dairy > Milk.'
  const byId = new Map(categories.map((category) => [category.id, category]))
  const parentOf = (category: CategoryDto) => (category.parentId ? byId.get(category.parentId) : undefined)

  if (second !== undefined) {
    const found = categories.filter((category) => key(category.name) === second && key(parentOf(category)?.name ?? '') === first)
    return found[0] ?? `There is no category "${shown}".`
  }
  const found = categories.filter((category) => key(category.name) === first)
  const mains = found.filter((category) => category.parentId === null)
  const one = found.length === 1 ? found[0] : mains.length === 1 ? mains[0] : undefined
  if (one) return one
  if (!found[0]) return `There is no category "${shown}".`
  const parent = parentOf(found[0])
  return `More than one category is called "${shown}". Write it with its main category, such as ${parent?.name ?? 'Main'} > ${found[0].name}.`
}

/** What replaces a message of the checker itself, such as "Too big: expected string to have <=120 characters". */
const plain: Record<string, string> = {
  name: 'The name can have 2 to 120 letters.',
  brand: 'The brand can have at most 60 letters.',
  category: 'Enter the category.',
  description: 'The description can have at most 500 letters.',
  image: 'The photo link must start with https://',
  packs: 'A product can have 1 to 10 pack sizes.',
  label: 'The pack size can have at most 40 letters.',
  pricePaise: 'The price must be a whole number of paise, 0 or more.',
  mrpPaise: 'The MRP must be a whole number of paise, 0 or more.',
  stock: 'The stock must be a whole number from 0 to 100000.',
}

/** The first thing that is wrong with a row, in words a seller can read. `packs` is how many pack sizes the row has. */
function problemOf(issue: { path: PropertyKey[]; message: string } | undefined, packs = 1) {
  if (!issue) return 'This product is not written correctly.'
  const [field, index, part] = issue.path
  const inPack = field === 'packs' && typeof index === 'number'
  // With one pack size there is nothing to tell apart.
  const where = inPack && packs > 1 ? `Pack size ${index + 1}: ` : ''
  // The messages written in the contracts are plain already.
  if (!/^(Too (big|small)|Invalid)/.test(issue.message)) return where + issue.message
  return where + (plain[String(inPack ? part : field)] ?? 'This product is not written correctly.')
}

const nameIn = (raw: unknown) =>
  typeof raw === 'object' && raw !== null && 'name' in raw && typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : ''
const packsIn = (raw: unknown) =>
  typeof raw === 'object' && raw !== null && 'packs' in raw && Array.isArray(raw.packs) ? raw.packs.length : 1

export type CheckedRow = {
  name: string
  /** Empty when the row can be added. */
  problem: string
  /** The product to create. Only without a problem. */
  input?: StoreProductInput
}

/**
 * Checks every row by the rules of a single product. Nothing here reads the database, so it is tested without one.
 * `existing` are the names of the products the store already has.
 */
export function checkRows(rows: unknown[], categories: CategoryDto[], existing: Iterable<string>): CheckedRow[] {
  const inStore = new Set([...existing].map(key))
  const inList = new Set<string>()

  return rows.map((raw) => {
    const shaped = bulkRowSchema.safeParse(raw)
    if (!shaped.success) return { name: nameIn(raw), problem: problemOf(shaped.error.issues[0], packsIn(raw)) }
    const { category: written, packs, ...row } = shaped.data
    const name = nameIn(row)

    const category = findCategory(categories, written)
    if (typeof category === 'string') return { name, problem: category }
    const checked = storeProductInputSchema.safeParse({
      ...row,
      categoryId: category.id,
      // Named one by one, so that nothing else, such as the id of another product's pack, comes along.
      packs: packs.map(({ label, pricePaise, mrpPaise, stock }) => ({ label, pricePaise, mrpPaise: mrpPaise ?? 0, stock: stock ?? null })),
    })
    if (!checked.success) return { name, problem: problemOf(checked.error.issues[0], packs.length) }

    if (inStore.has(key(name))) return { name, problem: 'Your store already has a product with this name.' }
    if (inList.has(key(name))) return { name, problem: 'This name is in your list twice. Add the pack sizes to the first one.' }
    inList.add(key(name))
    return { name, problem: '', input: checked.data }
  })
}

/** Why the server refused a row that had passed the check, for example because the store became full. */
const refusalOf = (error: ApiError) => Object.values(error.fieldErrors ?? {})[0] ?? error.message

/**
 * Adds the rows that are right and says for each row what happened. Each product is created by itself, with its
 * pack sizes in one transaction, so a refused row never stops the others. With `check` nothing is created.
 */
export async function addMany(storeId: string, { check, rows }: BulkProducts): Promise<BulkResult> {
  const [categories, existing] = await Promise.all([
    browseCategories(),
    db.groceryProduct.findMany({ where: { storeId }, select: { name: true } }),
  ])
  const checked = checkRows(rows, categories, existing.map(({ name }) => name))
  let room = MAX_PRODUCTS - existing.length
  const results: BulkRowResult[] = []
  const refuse = (row: number, name: string, problem: string) => results.push({ row, name, status: 'refused', problem, productId: null })

  // One after the other: the limit of the store is counted again for every product.
  for (const [row, { name, problem, input }] of checked.entries()) {
    if (!input) {
      refuse(row, name, problem)
    } else if (check) {
      if (room-- > 0) results.push({ row, name, status: 'valid', problem: '', productId: null })
      else refuse(row, name, `A store can have at most ${MAX_PRODUCTS} products.`)
    } else {
      try {
        const product = await createProduct(storeId, input)
        results.push({ row, name, status: 'created', problem: '', productId: product.id })
      } catch (error) {
        // Anything else than a refusal, such as a lost connection, fails the request. Sending the list again is safe:
        // the products that were added are then refused as already in the store.
        if (!(error instanceof ApiError)) throw error
        refuse(row, name, refusalOf(error))
      }
    }
  }

  const count = (status: BulkRowResult['status']) => results.filter((result) => result.status === status).length
  return { check, created: count('created'), valid: count('valid'), refused: count('refused'), rows: results }
}
