import type { movementReasons, StockState } from '@contracts/warehousing'
import type { WarehouseProduct } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dayOf, today, type Tx } from './common'
import type { Free } from './rules'

/**
 * The only place that changes stock. A quantity changes only together with a movement, so the stock is always the sum
 * of its movements. Call `lockProducts` first: then one change at a time happens to a product.
 */

/** Always in the same order, so two orders with the same products never wait for each other. */
export async function lockProducts(tx: Tx, ids: readonly string[]) {
  for (const id of [...new Set(ids)].sort()) await tx.$queryRaw`SELECT id FROM warehouse_products WHERE id = ${id}::uuid FOR UPDATE`
}

/** True the first time. A phone that was offline can send the same scan again, and it then changes nothing. */
export async function isNewScan(tx: Tx, id: string, actorId: string) {
  const { count } = await tx.warehouseScan.createMany({ data: [{ id, actorId }], skipDuplicates: true })
  return count === 1
}

/** The bin with this code, when it may take these goods. */
export async function binFor(tx: Tx, warehouseId: string, code: string, product: WarehouseProduct, quantity: number) {
  const bin = await tx.warehouseBin.findUnique({ where: { warehouseId_code: { warehouseId, code } }, include: { zone: true } })
  if (!bin) throw ApiError.conflict(`There is no bin ${code} here.`, 'NO_SUCH_BIN')
  if (!bin.isActive || !bin.zone.isActive) throw ApiError.conflict(`The bin ${code} is closed.`, 'BIN_CLOSED')
  if (!bin.zone.goods.includes(product.goodsType)) throw ApiError.conflict(`The bin ${code} does not accept these goods.`, 'WRONG_GOODS')
  if (product.maxTenths !== null && (bin.zone.maxTenths === null || bin.zone.maxTenths > product.maxTenths)) throw ApiError.conflict(`The bin ${code} is too warm. These goods need a cold room of at most ${product.maxTenths / 10} °C.`, 'TOO_WARM')
  if (bin.maxGrams) {
    // Two products can go into one bin at the same moment.
    await tx.$queryRaw`SELECT id FROM warehouse_bins WHERE id = ${bin.id}::uuid FOR UPDATE`
    const inside = await tx.warehouseStock.findMany({ where: { binId: bin.id, quantity: { gt: 0 } }, include: { product: true } })
    const grams = inside.reduce((sum, one) => sum + one.quantity * one.product.unitGrams, quantity * product.unitGrams)
    if (grams > bin.maxGrams) throw ApiError.conflict(`This is too heavy for the bin ${code}: it takes ${bin.maxGrams / 1000} kg.`, 'TOO_HEAVY')
  }
  return bin
}

type Change = {
  warehouseId: string
  productId: string
  batchId: string
  state: StockState
  fromBinId?: string
  toBinId?: string
  quantity: number
  reason: (typeof movementReasons)[number]
  actorId: string
  orderId?: string
  note?: string
  /** These were promised to an order, which takes them now. */
  isReserved?: boolean
}

export async function post(tx: Tx, { isReserved = false, ...change }: Change) {
  const { warehouseId, productId, batchId, state, fromBinId, toBinId, quantity } = change
  const counted = await tx.warehouseCountLine.findFirst({ where: { binId: { in: [fromBinId, toBinId].flatMap((id) => id ?? []) }, count: { closedAt: null } }, include: { bin: true } })
  if (counted) throw ApiError.conflict(`The bin ${counted.bin.code} is being counted. Nothing moves there until the count is finished.`, 'BIN_COUNTED')
  if (fromBinId) {
    const from = await tx.warehouseStock.findUnique({ where: { binId_batchId_state: { binId: fromBinId, batchId, state } } })
    const free = from ? (isReserved ? from.reserved : from.quantity - from.reserved) : 0
    if (!from || free < quantity) throw ApiError.conflict(`Only ${free} can be taken from this bin. The rest is promised to orders.`, 'NOT_ENOUGH')
    await tx.warehouseStock.update({ where: { id: from.id }, data: { quantity: { increment: -quantity }, ...(isReserved ? { reserved: { increment: -quantity } } : {}) } })
  }
  if (toBinId) {
    await tx.warehouseStock.upsert({
      where: { binId_batchId_state: { binId: toBinId, batchId, state } },
      create: { warehouseId, productId, batchId, binId: toBinId, state, quantity },
      update: { quantity: { increment: quantity } },
    })
  }
  await tx.warehouseMovement.create({ data: change })
}

/** What can be promised to a new order. A bin that somebody has to count, or is counting, is left out. */
export async function freeStock(tx: Tx, productIds: readonly string[], warehouseIds: readonly string[]): Promise<Free[]> {
  const here = { productId: { in: [...productIds] }, warehouseId: { in: [...warehouseIds] } }
  const [rows, tasks, counted] = await Promise.all([
    tx.warehouseStock.findMany({ where: { ...here, state: 'good', quantity: { gt: 0 } }, include: { batch: true, bin: true } }),
    tx.warehouseCountTask.findMany({ where: { ...here, closedAt: null } }),
    tx.warehouseCountLine.findMany({ where: { count: { warehouseId: here.warehouseId, closedAt: null } } }),
  ])
  const day = today()
  return rows
    .filter(({ batch, bin }) => isSellable(batch, day) && bin.isActive)
    .filter(({ binId }) => !counted.some((one) => one.binId === binId))
    .filter((row) => !tasks.some(({ binId, productId }) => binId === row.binId && productId === row.productId))
    .map((row) => ({
      stockId: row.id, batchId: row.batchId, warehouseId: row.warehouseId, productId: row.productId, bin: row.bin.code, expiresOn: row.batch.expiresOn && dayOf(row.batch.expiresOn), free: row.quantity - row.reserved,
    }))
}
export const isSellable = (batch: { isBlocked: boolean; expiresOn: Date | null }, day = today()) => !batch.isBlocked && (!batch.expiresOn || dayOf(batch.expiresOn) > day)

/** Finds a product of this seller by its barcode or its SKU. */
export const isCodeOf = ({ sku, barcode }: { sku: string; barcode: string }, code: string) => code.trim().toUpperCase() === sku || (barcode !== '' && code.trim() === barcode)

/** Takes free items out of these stock rows, in this order. Says how many of each batch. */
export async function takeOut(tx: Tx, rows: readonly { batchId: string; binId: string; quantity: number; reserved: number }[], quantity: number, change: Omit<Change, 'batchId' | 'fromBinId' | 'toBinId' | 'quantity' | 'isReserved'>) {
  const free = rows.reduce((sum, row) => sum + row.quantity - row.reserved, 0)
  if (free < quantity) throw ApiError.conflict(`Only ${free} are free here. The rest is promised to orders.`, 'NOT_ENOUGH')
  const taken: { batchId: string; quantity: number }[] = []
  let open = quantity
  for (const { batchId, binId, ...row } of rows) {
    const part = Math.min(open, row.quantity - row.reserved)
    if (part <= 0) continue
    await post(tx, { ...change, batchId, fromBinId: binId, quantity: part })
    taken.push({ batchId, quantity: part })
    open -= part
  }
  return taken
}
