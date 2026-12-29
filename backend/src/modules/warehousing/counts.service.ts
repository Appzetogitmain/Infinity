import type { z } from 'zod'
import type { StockState } from '@contracts/warehousing'
import type { countDecisionSchema, countedSchema, countPlanSchema, CountResultDto, CountSheetDto } from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { newCode, tellSeller, tellWarehouse, type Tx } from './common'
import { lockProducts, post } from './stock'

/** Checks that the bins hold what the system says. Nobody who counts ever reads the expected number. */

export type Viewer = { id: string; isManager: boolean }
const parts = { lines: { include: { bin: true, batch: true, product: { include: { seller: true } } } } } as const satisfies Prisma.WarehouseCountInclude
type Row = Prisma.WarehouseCountGetPayload<{ include: typeof parts }>
type Line = Pick<Row['lines'][number], 'expected' | 'counted' | 'recounted'>
const finalOf = ({ counted, recounted }: Line) => recounted ?? counted ?? 0
const isDifferent = (line: Line) => finalOf(line) !== line.expected

const dto = ({ lines, ...row }: Row, viewer: Viewer): CountSheetDto => ({
  id: row.id, code: row.code, status: row.status as CountSheetDto['status'], reason: row.reason, createdAt: row.createdAt.toISOString(), closedAt: row.closedAt?.toISOString() ?? null,
  lines: lines.map(({ id, bin, batch, product, state, expected, counted, countedBy, recounted, isCorrected }) => ({
    id, bin: bin.code, sellerName: product.seller.businessName, sku: product.sku, name: product.name, batch: batch.code, state: state as StockState,
    isOpen: row.status === 'counting' ? counted === null : row.status === 'recount' && recounted === null && counted !== expected && countedBy !== viewer.id,
    result: viewer.isManager && ['review', 'done'].includes(row.status) ? { expected, counted: counted ?? 0, recounted, isCorrected } : null,
  })).sort((a, b) => a.bin.localeCompare(b.bin) || a.sku.localeCompare(b.sku)),
})
async function find(warehouseId: string, id: string) {
  const row = await db.warehouseCount.findFirst({ where: { id, warehouseId }, include: parts })
  if (!row) throw ApiError.notFound('Count')
  return row
}
export const get = async (warehouseId: string, viewer: Viewer, id: string) => dto(await find(warehouseId, id), viewer)
export const list = async (warehouseId: string, viewer: Viewer) => (await db.warehouseCount.findMany({ where: { warehouseId }, include: parts, orderBy: { createdAt: 'desc' }, take: 100 })).map((row) => dto(row, viewer))

/** From now nothing moves in these bins, and no new order gets anything from them. */
export async function plan(warehouseId: string, viewer: Viewer, { bins: codes, reason }: z.infer<typeof countPlanSchema>) {
  const wanted = [...new Set(codes)]
  const bins = await db.warehouseBin.findMany({ where: { warehouseId, code: { in: wanted } } })
  const missing = wanted.find((code) => !bins.some((bin) => bin.code === code))
  if (missing) throw ApiError.validation({ bins: `There is no bin ${missing} here.` })
  const inside = { warehouseId, binId: { in: bins.map(({ id }) => id) }, quantity: { gt: 0 } }
  const id = await db.$transaction(async (tx) => {
    // A movement that runs now is finished first.
    await lockProducts(tx, (await tx.warehouseStock.findMany({ where: inside })).map(({ productId }) => productId))
    const busy = await tx.warehouseCountLine.findFirst({ where: { binId: inside.binId, count: { closedAt: null } }, include: { bin: true } })
    if (busy) throw ApiError.conflict(`The bin ${busy.bin.code} is already being counted.`, 'BIN_COUNTED')
    const stock = await tx.warehouseStock.findMany({ where: inside })
    if (!stock.length) throw ApiError.conflict('Nothing is stored in these bins.', 'NOTHING_TO_COUNT')
    const count = await tx.warehouseCount.create({ data: { code: newCode('C'), warehouseId, reason, createdBy: viewer.id } })
    await tx.warehouseCountLine.createMany({ data: stock.map(({ binId, productId, batchId, state, quantity }) => ({ countId: count.id, binId, productId, batchId, state, expected: quantity })) })
    return count.id
  })
  await recordAudit(viewer.id, 'warehousing.count.plan', 'warehouse_count', id, { bins: wanted.length, reason })
  return get(warehouseId, viewer, id)
}

const close = async (tx: Tx, { id, lines }: Row, actorId: string) => {
  const closedAt = new Date()
  await tx.warehouseCount.update({ where: { id }, data: { status: 'done', closedAt } })
  // What an order missed in these bins is counted with this.
  await tx.warehouseCountTask.updateMany({ where: { binId: { in: lines.map(({ binId }) => binId) }, closedAt: null }, data: { closedAt, closedBy: actorId } })
}

/** The first number of each line, and where it is not the expected one, a second number by another person. */
export async function enter(warehouseId: string, viewer: Viewer, id: string, { lineId, quantity }: z.infer<typeof countedSchema>) {
  await find(warehouseId, id)
  const isReady = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM warehouse_counts WHERE id = ${id}::uuid FOR UPDATE`
    const row = await tx.warehouseCount.findUniqueOrThrow({ where: { id }, include: parts })
    const line = row.lines.find((one) => one.id === lineId)
    if (!line) throw ApiError.notFound('Line')
    if (row.status === 'counting') {
      if (line.counted !== null) throw ApiError.conflict('This is already counted.', 'ALREADY_COUNTED')
      await tx.warehouseCountLine.update({ where: { id: lineId }, data: { counted: quantity, countedBy: viewer.id } })
      line.counted = quantity
      if (row.lines.some(({ counted }) => counted === null)) return false
      if (row.lines.some(isDifferent)) await tx.warehouseCount.update({ where: { id }, data: { status: 'recount' } })
      else await close(tx, row, viewer.id)
      return false
    }
    if (row.status !== 'recount' || line.counted === line.expected || line.recounted !== null) throw ApiError.conflict('This does not have to be counted now.', 'ALREADY_COUNTED')
    if (line.countedBy === viewer.id) throw ApiError.conflict('Another person has to do the second count.', 'OTHER_PERSON')
    await tx.warehouseCountLine.update({ where: { id: lineId }, data: { recounted: quantity, recountedBy: viewer.id } })
    line.recounted = quantity
    if (row.lines.some(({ counted, expected, recounted }) => counted !== expected && recounted === null)) return false
    if (row.lines.some(isDifferent)) {
      await tx.warehouseCount.update({ where: { id }, data: { status: 'review' } })
      return true
    }
    await close(tx, row, viewer.id)
    return false
  })
  if (isReady) tellWarehouse(warehouseId, id, 'A count found a difference', 'Look at it and approve the correction.')
  return get(warehouseId, viewer, id)
}

/** Only here a count changes stock: as movements with the reason, all together or none. */
export async function decide(warehouseId: string, viewer: Viewer, id: string, { isApproved, reason }: z.infer<typeof countDecisionSchema>) {
  const { lines, code } = await find(warehouseId, id)
  const wrong = lines.filter(isDifferent)
  await db.$transaction(async (tx) => {
    await lockProducts(tx, wrong.map(({ productId }) => productId))
    await tx.$queryRaw`SELECT id FROM warehouse_counts WHERE id = ${id}::uuid FOR UPDATE`
    const row = await tx.warehouseCount.findUniqueOrThrow({ where: { id }, include: parts })
    if (row.status !== 'review') throw ApiError.conflict('This count does not wait for an approval.', 'INVALID_TRANSITION')
    await close(tx, row, viewer.id)
    for (const line of isApproved ? wrong : []) {
      const difference = finalOf(line) - line.expected
      const { binId, batchId, productId } = line
      const state = line.state as StockState
      const now = await tx.warehouseStock.findUniqueOrThrow({ where: { binId_batchId_state: { binId, batchId, state } } })
      if (now.quantity + difference < now.reserved) throw ApiError.conflict(`${now.reserved} × ${line.product.sku} in ${line.bin.code} are promised to orders. Put those orders on hold first.`, 'PROMISED')
      const change = { warehouseId, productId, batchId, state, quantity: Math.abs(difference), reason: 'corrected', note: `${code}: ${reason}`, actorId: viewer.id } as const
      await post(tx, difference > 0 ? { ...change, toBinId: binId } : { ...change, fromBinId: binId })
    }
    await tx.warehouseCountLine.updateMany({ where: { id: { in: wrong.map((line) => line.id) } }, data: { isCorrected: isApproved, note: reason } })
  })
  await recordAudit(viewer.id, isApproved ? 'warehousing.count.approve' : 'warehousing.count.refuse', 'warehouse_count', id, { lines: wrong.length, reason })
  if (isApproved) for (const sellerId of new Set(wrong.map(({ product }) => product.sellerId))) tellSeller(sellerId, `${id}:${sellerId}`, 'A count corrected your stock', reason)
  return get(warehouseId, viewer, id)
}

/** What finished counts said about the goods of a seller. */
export async function results(sellerId: string): Promise<CountResultDto[]> {
  const rows = await db.warehouseCountLine.findMany({ where: { product: { sellerId }, count: { status: 'done' } }, include: { bin: true, batch: true, product: true, count: { include: { warehouse: true } } }, orderBy: { createdAt: 'desc' }, take: 500 })
  return rows.map((row) => ({
    id: row.id, code: row.count.code, warehouseName: row.count.warehouse.name, bin: row.bin.code, sku: row.product.sku, batch: row.batch.code, expected: row.expected, counted: finalOf(row), isCorrected: row.isCorrected, note: row.note, closedAt: row.count.closedAt!.toISOString(),
  }))
}
