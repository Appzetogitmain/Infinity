import type { z } from 'zod'
import { LOW_STOCK } from '@contracts/grocery/partner'
import {
  STOCK_PAGE,
  stockChangeSchema,
  type ChangeStock,
  type ListStock,
  type StockChange,
  type StockFilter,
  type stockHistorySchema,
  type StockListDto,
  type StockResult,
} from '@contracts/grocery/stock'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Stock, one row for each pack size. An order takes units off the pack that was bought, a cancelled one puts them back. */

type StockEntry = { packId: string; before: number | null; after: number | null; reason: 'manual' | 'bulk' | 'sheet' | 'form' | 'seller'; actorId: string }

/** Keeps who changed a count. Nothing is written when it stayed the same. */
export async function recordStock(tx: Prisma.TransactionClient, { before, after, ...entry }: StockEntry) {
  if (before === after) return
  await tx.groceryStockChange.create({ data: { ...entry, delta: (after ?? 0) - (before ?? 0), after } })
}

/** Nobody else, an order included, changes this count until the transaction ends. */
export const lockPack = (tx: Prisma.TransactionClient, id: string) =>
  tx.$executeRaw`SELECT id FROM grocery_packs WHERE id = ${id}::uuid FOR UPDATE`

/* ---------- The list ---------- */

/** The same rules as `stockState`, for the database. */
function whereState(state: StockFilter): Prisma.GroceryPackWhereInput {
  const { lowStockAt } = db.groceryPack.fields
  const out = { stock: { lte: 0 } }
  const low = { stock: { gt: 0 }, OR: [{ lowStockAt: null, stock: { lte: LOW_STOCK } }, { stock: { lte: lowStockAt } }] }
  if (state === 'untracked') return { stock: null }
  if (state === 'out') return out
  if (state === 'low') return low
  if (state === 'attention') return { OR: [out, low] }
  return { stock: { gt: 0 }, OR: [{ lowStockAt: null, stock: { gt: LOW_STOCK } }, { stock: { gt: lowStockAt } }] }
}

export async function list({ search, storeId, status, page }: ListStock): Promise<StockListDto> {
  const contains = { contains: search, mode: 'insensitive' } as const
  const where: Prisma.GroceryPackWhereInput = {
    product: { storeId },
    ...(search
      ? { OR: [{ label: contains }, { sku: contains }, { product: { name: contains } }, { product: { category: { name: contains } } }] }
      : {}),
  }
  const count = (state?: StockFilter) => db.groceryPack.count({ where: state ? { AND: [where, whereState(state)] } : where })
  const shown = status ? { AND: [where, whereState(status)] } : where
  const [rows, total, all, low, out, untracked] = await Promise.all([
    db.groceryPack.findMany({
      where: shown,
      include: { product: { include: { store: { select: { name: true } }, category: { select: { name: true } } } } },
      orderBy: [{ product: { name: 'asc' } }, { productId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * STOCK_PAGE,
      take: STOCK_PAGE,
    }),
    count(status),
    count(),
    count('low'),
    count('out'),
    count('untracked'),
  ])
  return {
    rows: rows.map(({ id, label, sku, stock, lowStockAt, product }) => ({
      packId: id,
      productName: product.name,
      packLabel: label,
      image: product.image,
      storeName: product.store.name,
      categoryName: product.category.name,
      sku,
      stock,
      lowStockAt,
      isAvailable: product.isAvailable,
    })),
    total,
    summary: { all, low, out, untracked },
  }
}

/* ---------- Changing ---------- */

/** The count after a change. Adding to a pack that was not counted starts the count; it never goes below 0. */
export function nextStock(now: number | null, { set, add }: Pick<StockChange, 'set' | 'add'>) {
  if (add === undefined) return set === undefined ? now : set
  if (now === null && add < 0) throw ApiError.conflict('This pack size is not counted yet. Set a count first.', 'NOT_COUNTED')
  return Math.min(100_000, Math.max(0, (now ?? 0) + add))
}

async function packOf({ packId, sku }: StockChange, storeId?: string) {
  if (packId) return packId
  const found = await db.groceryPack.findMany({ where: { sku, product: { storeId } }, select: { id: true }, take: 2 })
  if (found.length > 1) throw ApiError.conflict(`More than one pack size has the SKU ${sku}. Choose one store, or use the packId column.`, 'SKU_TWICE')
  if (!found[0]) throw ApiError.notFound(`A pack size with the SKU ${sku}`)
  return found[0].id
}

async function changeOne(change: StockChange, { source, storeId }: ChangeStock, staffId: string) {
  const id = await packOf(change, storeId)
  await db.$transaction(async (tx) => {
    await lockPack(tx, id)
    const pack = await tx.groceryPack.findUnique({ where: { id } })
    if (!pack) throw ApiError.notFound('Pack size')
    const stock = nextStock(pack.stock, change)
    await tx.groceryPack.update({ where: { id }, data: { stock, lowStockAt: change.lowStockAt } })
    await recordStock(tx, { packId: id, before: pack.stock, after: stock, reason: source, actorId: staffId })
  })
}

/** Why a row was refused, or undefined when it was saved. */
async function tryOne(raw: unknown, input: ChangeStock, staffId: string) {
  const checked = stockChangeSchema.safeParse(raw)
  if (!checked.success) return checked.error.issues[0]?.message ?? 'This row is not written correctly.'
  try {
    await changeOne(checked.data, input, staffId)
    return undefined
  } catch (error) {
    // Anything else than a refusal, such as a lost connection, fails the request.
    if (!(error instanceof ApiError)) throw error
    return error.message
  }
}

const AT_ONCE = 5

/** Every row is saved by itself and its problem is told, so one wrong row of a sheet does not stop the others. */
export async function change(input: ChangeStock, staffId: string): Promise<StockResult> {
  const problems: StockResult['problems'] = []
  for (let start = 0; start < input.rows.length; start += AT_ONCE) {
    const answers = await Promise.all(input.rows.slice(start, start + AT_ONCE).map((raw) => tryOne(raw, input, staffId)))
    answers.forEach((problem, i) => problem && problems.push({ row: start + i + 1, problem }))
  }
  const changed = input.rows.length - problems.length
  if (changed) await recordAudit(staffId, 'grocery.stock.change', 'grocery_pack', undefined, { source: input.source, changed, refused: problems.length })
  return { changed, problems }
}

/* ---------- History ---------- */

const HISTORY = 50

/** The newest changes of one pack: what people changed, and what its orders took and gave back. */
export async function history(packId: string): Promise<z.infer<typeof stockHistorySchema>> {
  const pack = await db.groceryPack.findUnique({ where: { id: packId }, include: { product: { select: { storeId: true } } } })
  if (!pack) throw ApiError.notFound('Pack size')
  const [changes, lines] = await Promise.all([
    db.groceryStockChange.findMany({ where: { packId }, orderBy: { createdAt: 'desc' }, take: HISTORY }),
    db.groceryOrderItem.findMany({
      where: { packId, order: { storeId: pack.product.storeId } },
      include: {
        order: {
          select: {
            number: true,
            createdAt: true,
            order: { select: { events: { where: { toStatus: { startsWith: 'cancelled' } }, select: { createdAt: true } } } },
          },
        },
      },
      orderBy: { order: { createdAt: 'desc' } },
      take: HISTORY,
    }),
  ])
  const staff = await db.adminUser.findMany({ where: { id: { in: changes.map((c) => c.actorId) } }, select: { id: true, name: true } })
  const nameOf = new Map(staff.map(({ id, name }) => [id, name]))

  const byPeople = changes.map(({ id, createdAt, delta, after, reason, actorId }) => ({
    id,
    at: createdAt.toISOString(),
    delta,
    after,
    reason: after === null ? ('untracked' as const) : (reason as StockEntry['reason']),
    by: reason === 'seller' ? 'Seller' : (nameOf.get(actorId) ?? ''),
  }))
  const byOrders = lines.flatMap(({ id, quantity, order }) => [
    { id, at: order.createdAt.toISOString(), delta: -quantity, after: null, reason: 'sale' as const, by: order.number },
    ...order.order.events.map(({ createdAt }) => ({
      id: `${id}-back`,
      at: createdAt.toISOString(),
      delta: quantity,
      after: null,
      reason: 'cancel' as const,
      by: order.number,
    })),
  ])
  return [...byPeople, ...byOrders].sort((a, b) => b.at.localeCompare(a.at)).slice(0, HISTORY)
}
