import type { z } from 'zod'
import type { correctStockSchema, CountTaskDto, damageStockSchema, moveStockSchema, MovementDto, ProductDto, ProductInput, StockDto } from '@contracts/warehousing'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf, tellSeller, today, type Tx } from './common'
import { holdOrdersOf } from './orders.service'
import { binFor, isNewScan, isSellable, lockProducts, post } from './stock'

/** Products, what is where, and the changes people make by hand. */

const MAX_PRODUCTS = 5_000

/* ---------- Products of a seller ---------- */

export async function products(sellerId: string): Promise<ProductDto[]> {
  const rows = await db.warehouseProduct.findMany({ where: { sellerId }, include: { stock: { where: { quantity: { gt: 0 } }, include: { batch: true, bin: true } } }, orderBy: { createdAt: 'desc' } })
  const moving = await db.warehouseLoadLine.findMany({ where: { isPlan: false, load: { sellerId, status: { in: ['loading', 'in_transit', 'arrived'] } } } })
  return rows.map(({ id, sku, name, barcode, goodsType, hasExpiry, unitGrams, lowStockAt, isActive, isHygiene, safetyStock, maxTenths, stock }) => {
    const sum = (list: typeof stock, field: 'quantity' | 'reserved') => list.reduce((total, one) => total + one[field], 0)
    const good = stock.filter(({ state, batch }) => state === 'good' && isSellable(batch))
    const onHand = sum(stock, 'quantity')
    const available = sum(good, 'quantity') - sum(good, 'reserved')
    const reserved = sum(stock, 'reserved')
    return {
      id, sku, name, barcode, goodsType: goodsType as ProductDto['goodsType'], hasExpiry, unitGrams, lowStockAt, isActive, isHygiene, safetyStock, maxTenths, onHand, reserved, blocked: onHand - reserved - available, available, isLow: isActive && lowStockAt > 0 && available <= lowStockAt,
      inTransit: moving.filter(({ productId }) => productId === id).reduce((sum, one) => sum + one.loaded - one.received - one.lost - one.returned, 0), forChannels: Math.max(0, available - safetyStock),
    }
  })
}

export async function saveProduct(sellerId: string, id: string | null, input: ProductInput) {
  const before = id ? await db.warehouseProduct.findFirst({ where: { id, sellerId } }) : null
  if (id && !before) throw ApiError.notFound('Product')
  if (!id && (await db.warehouseProduct.count({ where: { sellerId } })) >= MAX_PRODUCTS) throw ApiError.conflict(`At most ${MAX_PRODUCTS} products.`, 'TOO_MANY')
  const others = await db.warehouseProduct.findMany({ where: { sellerId, OR: [{ sku: input.sku }, { barcode: input.sku }, ...(input.barcode ? [{ barcode: input.barcode }, { sku: input.barcode.toUpperCase() }] : [])] } })
  for (const one of others.filter((other) => other.id !== id)) {
    // Scanning a code must always give one product.
    throw ApiError.validation(one.sku === input.sku ? { sku: 'You already have a product with this SKU.' } : { barcode: `This code already belongs to ${one.sku}.` })
  }
  if (before && (before.hasExpiry !== input.hasExpiry || before.goodsType !== input.goodsType) && (await db.warehouseStock.count({ where: { productId: before.id, quantity: { gt: 0 } } }))) {
    throw ApiError.conflict('The kind of goods and the expiry cannot change while there is stock.', 'HAS_STOCK')
  }
  if (id) await db.warehouseProduct.update({ where: { id }, data: input })
  else await db.warehouseProduct.create({ data: { ...input, sellerId } })
  return products(sellerId)
}

/** One message a day, from nine in the morning, with everything that runs low. */
export async function tellLowStock() {
  const day = today()
  if (new Date(Date.now() + 330 * 60_000).getUTCHours() < 9) return
  const isDue = { OR: [{ lowStockToldOn: null }, { lowStockToldOn: { lt: dateOf(day) } }] }
  for (const { id } of await db.warehouseSeller.findMany({ where: { ...isDue, products: { some: { lowStockAt: { gt: 0 } } } }, take: 200 })) {
    const { count } = await db.warehouseSeller.updateMany({ where: { id, ...isDue }, data: { lowStockToldOn: dateOf(day) } })
    const low = count ? (await products(id)).filter(({ isLow }) => isLow) : []
    if (!low.length) continue
    const names = low.slice(0, 5).map(({ sku, available }) => `${sku} (${available} left)`).join(', ')
    tellSeller(id, `low:${day}`, low.length === 1 ? 'A product runs low' : `${low.length} products run low`, low.length > 5 ? `${names} and ${low.length - 5} more.` : `${names}.`)
  }
}

/* ---------- What is where ---------- */

/** One bin and one batch in each row. A seller sees only their own goods. */
export async function stock(scope: { sellerId: string } | { warehouseId: string }): Promise<StockDto[]> {
  const rows = await db.warehouseStock.findMany({
    where: { quantity: { gt: 0 }, ...('sellerId' in scope ? { product: { sellerId: scope.sellerId } } : scope) }, include: { product: { include: { seller: true } }, batch: true, bin: true, warehouse: true }, take: 5_000,
  })
  return rows
    .map(({ id, product, batch, batchId, bin, warehouse, state, quantity, reserved }) => ({
      id, sellerName: product.seller.businessName, productId: product.id, sku: product.sku, name: product.name, barcode: product.barcode, batchId, batch: batch.code, expiresOn: batch.expiresOn && dayOf(batch.expiresOn),
      isBlocked: batch.isBlocked, warehouseName: warehouse.name, binId: bin.id, bin: bin.code, state: state as StockDto['state'], quantity, reserved,
    }))
    .sort((a, b) => a.sku.localeCompare(b.sku) || a.bin.localeCompare(b.bin))
}

export async function movements(scope: { sellerId: string } | { warehouseId: string }): Promise<MovementDto[]> {
  const rows = await db.warehouseMovement.findMany({
    where: 'sellerId' in scope ? { product: { sellerId: scope.sellerId } } : scope, include: { product: true, batch: true }, orderBy: { createdAt: 'desc' }, take: 500,
  })
  const ids = <T>(values: (T | null)[]) => [...new Set(values.filter((value): value is T => value !== null))]
  const [bins, people] = await Promise.all([
    db.warehouseBin.findMany({ where: { id: { in: ids(rows.flatMap(({ fromBinId, toBinId }) => [fromBinId, toBinId])) } } }), db.account.findMany({ where: { id: { in: ids(rows.map(({ actorId }) => actorId)) } } }),
  ])
  const code = new Map(bins.map((bin) => [bin.id, bin.code]))
  const person = new Map(people.map(({ id, name }) => [id, name]))
  return rows.map((row) => ({
    id: row.id, sku: row.product.sku, batch: row.batch.code, state: row.state as MovementDto['state'], from: code.get(row.fromBinId ?? '') ?? '', to: code.get(row.toBinId ?? '') ?? '', quantity: row.quantity,
    // A seller does not read the names of the people who work there.
    reason: row.reason as MovementDto['reason'], note: row.note, person: 'sellerId' in scope ? '' : (person.get(row.actorId) ?? ''), at: row.createdAt.toISOString(),
  }))
}

/* ---------- Changes by hand ---------- */

type StockRow = Prisma.WarehouseStockGetPayload<{ include: { product: true } }>
/** Runs once for each scan, with the stock as it is at that moment. */
async function change(warehouseId: string, actorId: string, scanId: string, stockId: string, work: (tx: Tx, row: StockRow) => Promise<void>) {
  const where = { id: stockId, warehouseId }
  const seen = await db.warehouseStock.findFirst({ where })
  if (!seen) throw ApiError.notFound('Stock')
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    await lockProducts(tx, [seen.productId])
    await work(tx, await tx.warehouseStock.findFirstOrThrow({ where, include: { product: true } }))
  })
  return stock({ warehouseId })
}
const placeOf = ({ warehouseId, productId, batchId, state }: StockRow) => ({ warehouseId, productId, batchId, state: state as StockDto['state'] })

export const moveStock = (warehouseId: string, actorId: string, { scanId, stockId, toBin, quantity }: z.infer<typeof moveStockSchema>) =>
  change(warehouseId, actorId, scanId, stockId, async (tx, row) => {
    const bin = await binFor(tx, warehouseId, toBin, row.product, quantity)
    if (bin.id === row.binId) throw ApiError.validation({ toBin: 'It is already in this bin.' })
    await post(tx, { ...placeOf(row), fromBinId: row.binId, toBinId: bin.id, quantity, reason: 'moved', actorId })
  })

/** It stays in its bin, but no order gets it any more. */
export async function markDamaged(warehouseId: string, actorId: string, { scanId, stockId, quantity, reason }: z.infer<typeof damageStockSchema>) {
  const rows = await change(warehouseId, actorId, scanId, stockId, async (tx, row) => {
    if (row.state !== 'good') throw ApiError.conflict('This is already marked as damaged.', 'ALREADY_DAMAGED')
    const shared = { ...placeOf(row), quantity, reason: 'damaged', note: reason, actorId } as const
    await post(tx, { ...shared, fromBinId: row.binId })
    await post(tx, { ...shared, state: 'damaged', toBinId: row.binId })
  })
  await recordAudit(actorId, 'warehousing.stock.damaged', 'warehouse_stock', stockId, { quantity, reason })
  return rows
}

/** Sets a bin to what was really counted, as a movement with a reason. */
export async function correct(warehouseId: string, actorId: string, { scanId, stockId, quantity, reason }: z.infer<typeof correctStockSchema>) {
  let before = quantity
  const rows = await change(warehouseId, actorId, scanId, stockId, async (tx, row) => {
    before = row.quantity
    const difference = quantity - row.quantity
    if (!difference) return
    if (quantity < row.reserved) throw ApiError.conflict(`${row.reserved} of these are promised to orders. Put those orders on hold first.`, 'PROMISED')
    const shared = { ...placeOf(row), quantity: Math.abs(difference), reason: 'corrected', note: reason, actorId } as const
    await post(tx, difference > 0 ? { ...shared, toBinId: row.binId } : { ...shared, fromBinId: row.binId })
  })
  await recordAudit(actorId, 'warehousing.stock.correct', 'warehouse_stock', stockId, { before, after: quantity, reason })
  return rows
}

/** A blocked batch cannot be promised from the same moment. Orders that already have it, in any warehouse, are put on hold. */
export async function blockBatch(warehouseId: string, actorId: string, batchId: string, isBlocked: boolean, reason: string) {
  const inside = await db.warehouseStock.findFirst({ where: { batchId, warehouseId } })
  if (!inside) throw ApiError.notFound('Batch')
  await db.$transaction(async (tx) => {
    await lockProducts(tx, [inside.productId])
    await tx.warehouseBatch.update({ where: { id: batchId }, data: { isBlocked } })
  })
  await recordAudit(actorId, 'warehousing.batch.block', 'warehouse_batch', batchId, { isBlocked, reason })
  if (isBlocked) await holdOrdersOf([batchId], `A batch of this order was blocked: ${reason}`)
  return stock({ warehouseId })
}

export const countTasks = async (warehouseId: string): Promise<CountTaskDto[]> =>
  (await db.warehouseCountTask.findMany({ where: { warehouseId, closedAt: null }, include: { bin: true, product: true }, orderBy: { createdAt: 'asc' } })).map(({ id, bin, product, reason, createdAt }) => ({
    id, bin: bin.code, sku: product.sku, reason, createdAt: createdAt.toISOString(),
  }))
/** The bin was counted, and corrected where it was wrong. New orders can use it again. */
export async function closeCount(warehouseId: string, actorId: string, id: string) {
  const { count } = await db.warehouseCountTask.updateMany({ where: { id, warehouseId, closedAt: null }, data: { closedAt: new Date(), closedBy: actorId } })
  if (!count) throw ApiError.notFound('Count')
  await recordAudit(actorId, 'warehousing.count.close', 'warehouse_count_task', id)
  return countTasks(warehouseId)
}
