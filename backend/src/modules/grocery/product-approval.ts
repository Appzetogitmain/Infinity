import { randomUUID } from 'node:crypto'
import type { ProductDto } from '@contracts/grocery'
import type { StoreProductInput } from '@contracts/grocery/partner'
import { pendingEditSchema, type EditField, type PendingEdit, type PendingPack } from '@contracts/grocery/products'

/** The rules of a seller's change to an approved product. Nothing here reads the database, so it is tested without one. */

type Changes = PendingEdit['changes']
const simple = ['name', 'brand', 'description', 'image', 'categoryId'] as const

/** What is kept in the row. Null when nothing waits and nothing was turned down. */
export const editOf = (stored: unknown): PendingEdit | null => (stored ? pendingEditSchema.parse(stored) : null)

/** The packs as a seller sent them, each with an id. Checked before: an id that is sent belongs to this product. */
export const namedPacks = (packs: StoreProductInput['packs']): PendingPack[] =>
  packs.map(({ id, label, pricePaise, mrpPaise, stock }) => ({ id: id ?? randomUUID(), label, pricePaise, mrpPaise, stock }))

/** The stock is left out: a new count never waits. */
const sameShelf = (a: PendingPack[], b: PendingPack[]) =>
  a.length === b.length &&
  a.every((pack, i) => {
    const other = b[i]!
    return pack.id === other.id && pack.label === other.label && pack.pricePaise === other.pricePaise && pack.mrpPaise === other.mrpPaise
  })

/** What of `next` differs from the live product. Empty when it is the same again. The count of a pack that is on sale never waits. */
export function changesOf(live: ProductDto, next: Omit<StoreProductInput, 'packs'> & { packs: PendingPack[] }): Changes {
  const changes: Changes = {}
  for (const field of simple) if (live[field] !== next[field]) changes[field] = next[field]
  const onSale = new Set(live.packs.map((pack) => pack.id))
  if (!sameShelf(live.packs, next.packs)) changes.packs = next.packs.map((pack) => (onSale.has(pack.id) ? { ...pack, stock: null } : pack))
  return changes
}

/** The product with the waiting change in it. Packs that are on sale show their real stock. */
export function withEdit(live: ProductDto, edit: PendingEdit | null): ProductDto {
  if (edit?.status !== 'pending') return live
  const { packs, ...changes } = edit.changes
  const stockOf = new Map(live.packs.map((pack) => [pack.id, pack.stock]))
  return {
    ...live,
    ...changes,
    packs: packs?.map((pack) => ({ ...pack, stock: stockOf.has(pack.id) ? stockOf.get(pack.id)! : pack.stock })) ?? live.packs,
  }
}

const rupees = (paise: number) => `₹${paise / 100}`
const packLine = ({ label, pricePaise, mrpPaise }: PendingPack) =>
  `${label} ${rupees(pricePaise)}${mrpPaise > pricePaise ? ` (MRP ${rupees(mrpPaise)})` : ''}`

/** Each waiting part next to what is live, for the admin to compare. */
export function describeEdit(live: ProductDto, changes: Changes, categoryName: (id: string) => string) {
  const show = (field: EditField, product: ProductDto) =>
    field === 'packs' ? product.packs.map(packLine).join(', ') : field === 'categoryId' ? categoryName(product.categoryId) : product[field]
  const next = withEdit(live, { status: 'pending', rejectionReason: '', changes })
  return (Object.keys(changes) as EditField[]).map((field) => ({ field, before: show(field, live), after: show(field, next) }))
}
