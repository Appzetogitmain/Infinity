import type { z } from 'zod'
import { DECISION_DAYS, isHygienic, type closeCaseSchema, type Decision, type GradeInput, type ReturnDto, type unknownParcelSchema } from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, later, newCode, tellSeller, tellWarehouse } from './common'
import * as orders from './orders.service'
import { binFor, isNewScan, lockProducts, post, takeOut } from './stock'

/** Goods that come back. The grade is a fact. The seller decides what happens with it, and the refund belongs to the shop. */

type Scope = { sellerId: string } | { warehouseId: string }
const parts = { warehouse: true, seller: true, order: true, product: true, batch: true, bin: true } as const satisfies Prisma.WarehouseReturnInclude
type Row = Prisma.WarehouseReturnGetPayload<{ include: typeof parts }>
const mayRepair = ({ grade, product }: Row) => grade === 'repair' && product !== null && !isHygienic(product)
const dto = (row: Row): ReturnDto => ({
  id: row.id, code: row.code, warehouse: { id: row.warehouseId, name: row.warehouse.name }, sellerName: row.seller?.businessName ?? '', externalId: row.order?.externalId ?? '', sku: row.product?.sku ?? '', name: row.product?.name ?? 'Unknown parcel', batch: row.batch?.code ?? '',
  quantity: row.quantity, grade: row.grade as ReturnDto['grade'], note: row.note, photos: row.photos, bin: row.bin?.code ?? '', decision: row.decision as ReturnDto['decision'], decideBy: new Date(row.createdAt.getTime() + DECISION_DAYS * 86_400_000).toISOString(),
  mayRepair: mayRepair(row), doneAt: row.doneAt?.toISOString() ?? null, result: row.result, createdAt: row.createdAt.toISOString(),
})
export const list = async (scope: Scope) => (await db.warehouseReturn.findMany({ where: scope, include: parts, orderBy: { createdAt: 'desc' }, take: 500 })).map(dto)
async function find(scope: Scope, id: string) {
  const row = await db.warehouseReturn.findFirst({ where: { id, ...scope }, include: parts })
  if (!row) throw ApiError.notFound('Return')
  return row
}

export async function forSeller(sellerId: string) {
  const { returnRule } = await db.warehouseSeller.findUniqueOrThrow({ where: { id: sellerId } })
  return { rule: returnRule as 'send_back' | 'dispose', items: await list({ sellerId }) }
}
export async function setRule(sellerId: string, returnRule: 'send_back' | 'dispose') {
  await db.warehouseSeller.update({ where: { id: sellerId }, data: { returnRule } })
  return forSeller(sellerId)
}

/** One returned item: a grade, a photo and a bin. Only what can be sold again goes back on sale. The last item closes the return. */
export async function grade(warehouseId: string, actorId: string, orderId: string, { scanId, allocationId, quantity, grade: result, bin: code, note, photos }: GradeInput) {
  const row = await orders.find({ warehouseId }, orderId)
  const allocation = row.allocations.find((one) => one.id === allocationId)
  if (!allocation) throw ApiError.notFound('Item')
  const { product } = row.lines.find((line) => line.id === allocation.lineId)!
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    if (row.order.status !== 'returning') throw ApiError.conflict('This order is not coming back.', 'NOT_RETURNING')
    if (result === 'sellable' && isHygienic(product)) throw ApiError.conflict('Food, medicine and hygiene items never go back on sale.', 'HYGIENE')
    await lockProducts(tx, [product.id])
    const now = await tx.warehouseAllocation.findUniqueOrThrow({ where: { id: allocationId } })
    const open = now.picked - now.returned
    if (quantity > open) throw ApiError.conflict(`Only ${open} are left to check.`, 'TOO_MANY_PLACED')
    const bin = await binFor(tx, warehouseId, code, product, quantity)
    const isSold = result === 'sellable'
    await post(tx, { warehouseId, productId: product.id, batchId: allocation.batchId, state: isSold ? 'good' : 'damaged', toBinId: bin.id, quantity, reason: 'put_back', orderId, note, actorId })
    await tx.warehouseAllocation.update({ where: { id: allocationId }, data: { returned: { increment: quantity } } })
    await tx.warehouseReturn.create({
      data: {
        code: newCode('R'), warehouseId, sellerId: row.sellerId, orderId, productId: product.id, batchId: allocation.batchId, binId: bin.id, quantity, grade: result, note, photos, actorId, ...(isSold ? { doneAt: new Date(), result: 'Back on sale' } : {}),
      },
    })
  })
  const after = await orders.find({ warehouseId }, orderId)
  if (after.order.status === 'returning' && after.allocations.every(({ picked, returned }) => picked === returned)) {
    await orders.move({ id: orderId, to: 'return_closed', actorId }).then(() => {
      tellSeller(row.sellerId, orderId, `${row.externalId} is back and checked`, 'Look at the grades and decide what happens with it.')
      later('trying the held orders again', () => orders.retryHeld(row.sellerId))
    }).catch(alreadyMoved)
  }
  return orders.get({ warehouseId }, orderId)
}

/** A parcel that belongs to no order gets a case number at once. */
export async function addUnknown(warehouseId: string, actorId: string, { note, photos }: z.infer<typeof unknownParcelSchema>) {
  await db.warehouseReturn.create({ data: { code: newCode('CASE'), warehouseId, grade: 'unknown', note, photos, actorId } })
  return list({ warehouseId })
}
export async function closeCase(warehouseId: string, actorId: string, id: string, { note }: z.infer<typeof closeCaseSchema>) {
  await find({ warehouseId }, id)
  const { count } = await db.warehouseReturn.updateMany({ where: { id, grade: 'unknown', doneAt: null }, data: { doneAt: new Date(), result: note } })
  if (!count) throw ApiError.conflict('This case is already closed.', 'ALREADY_ANSWERED')
  await recordAudit(actorId, 'warehousing.return.case', 'warehouse_return', id, { note })
  return list({ warehouseId })
}

export async function decide(sellerId: string, id: string, decision: Decision) {
  const row = await find({ sellerId }, id)
  if (decision === 'repair' && !mayRepair(row)) throw ApiError.conflict('This item cannot be repaired and sold.', 'NOT_REPAIRABLE')
  const { count } = await db.warehouseReturn.updateMany({ where: { id, decision: '', doneAt: null }, data: { decision } })
  if (!count) throw ApiError.conflict('This was already decided.', 'ALREADY_ANSWERED')
  tellWarehouse(row.warehouseId, id, `The seller decided about ${row.code}`, row.product?.sku ?? '')
  return forSeller(sellerId)
}
/** Nobody answered in time, so the rule of the seller decides. */
export async function decideLate() {
  const open = { decision: '', doneAt: null, sellerId: { not: null }, createdAt: { lt: new Date(Date.now() - DECISION_DAYS * 86_400_000) } }
  for (const { id, seller } of await db.warehouseReturn.findMany({ where: open, include: { seller: true }, take: 200 })) await db.warehouseReturn.updateMany({ where: { id, ...open }, data: { decision: seller!.returnRule } })
}

const results = { repair: ['repaired', 'Repaired and back on sale'], send_back: ['sent_back', 'Sent back to the seller'], dispose: ['disposed', 'Disposed of'] } as const
/** The warehouse did what was decided. */
export async function finish(warehouseId: string, actorId: string, id: string) {
  const { decision, productId, batchId, binId, quantity, code, sellerId, product } = await find({ warehouseId }, id)
  if (!decision || !productId || !batchId || !sellerId) throw ApiError.conflict('The seller has not decided yet.', 'NOT_DECIDED')
  const [reason, result] = results[decision as Decision]
  await db.$transaction(async (tx) => {
    await lockProducts(tx, [productId])
    const { count } = await tx.warehouseReturn.updateMany({ where: { id, doneAt: null }, data: { doneAt: new Date(), result } })
    if (!count) return
    const rows = await tx.warehouseStock.findMany({ where: { warehouseId, batchId, state: 'damaged', quantity: { gt: 0 } } })
    const from = rows.sort((a, b) => Number(b.binId === binId) - Number(a.binId === binId))
    const change = { warehouseId, productId, reason, note: code, actorId } as const
    await takeOut(tx, from, quantity, { ...change, state: 'damaged' })
    if (reason === 'repaired') await post(tx, { ...change, state: 'good', batchId, toBinId: from[0]!.binId, quantity })
  })
  tellSeller(sellerId, `${id}:done`, `${code}: ${result}`, `${quantity} × ${product?.sku ?? ''}`)
  return list({ warehouseId })
}
