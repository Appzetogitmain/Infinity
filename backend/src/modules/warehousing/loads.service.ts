import type { z } from 'zod'
import type { arriveSchema, leaveSchema, LoadDto, LoadScan, loadReturnSchema, LoadState, PersonDto, personInputSchema, ReleaseInput, StartLoad, TransferInput, Unload } from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma, WarehouseLoad } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { later, newCode, tellSeller, tellWarehouse, type Tx } from './common'
import { retryHeld } from './orders.service'
import { fairShares } from './rules'
import { binFor, freeStock, isCodeOf, isNewScan, isSellable, lockProducts, post, takeOut } from './stock'

/**
 * Goods on a vehicle: to another warehouse, or released to a person whom the seller listed. They leave the stock when they
 * are loaded and come into the next one when they are received. Between the two they are in transit, and no order gets them.
 */

type Scope = { sellerId: string } | { warehouseId: string }
const parts = { warehouse: true, toWarehouse: true, seller: true, person: true, lines: { include: { product: true, batch: true } } } as const satisfies Prisma.WarehouseLoadInclude
type Row = Prisma.WarehouseLoadGetPayload<{ include: typeof parts }>
const onWay = ({ loaded, received, refused, lost }: Row['lines'][number]) => loaded - received - refused - lost
const gramsOf = (lines: { product: { unitGrams: number }; quantity: number }[]) => lines.reduce((sum, { product, quantity }) => sum + product.unitGrams * quantity, 0)

const dto = (row: Row): LoadDto => ({
  id: row.id, code: row.code, status: row.status as LoadState, sellerName: row.seller.businessName, from: { id: row.warehouseId, name: row.warehouse.name }, to: row.toWarehouse && { id: row.toWarehouse.id, name: row.toWarehouse.name },
  person: row.person && { name: row.person.name, phone: row.person.phone }, vehicle: row.vehicle, driver: row.driver, phone: row.phone, maxGrams: row.maxGrams, seal: row.seal, sealNote: row.sealNote, grams: row.grams, note: row.note,
  createdAt: row.createdAt.toISOString(), leftAt: row.leftAt?.toISOString() ?? null, closedAt: row.closedAt?.toISOString() ?? null,
  plan: row.lines.filter(({ isPlan }) => isPlan).map(({ productId, product, batch, planned, loaded }) => ({ productId, sku: product.sku, name: product.name, batch: batch?.code ?? '', planned, loaded })),
  cargo: row.lines.filter(({ isPlan, loaded }) => !isPlan && loaded > 0).map(({ id, product, batch, loaded, received, refused, lost, returned, note }) => ({ id, sku: product.sku, name: product.name, batch: batch?.code ?? '', loaded, received, refused, lost, returned, note })),
})
const seenBy = (scope: Scope) => ('sellerId' in scope ? scope : { OR: [{ warehouseId: scope.warehouseId }, { toWarehouseId: scope.warehouseId }] })
export const list = async (scope: Scope) => (await db.warehouseLoad.findMany({ where: seenBy(scope), include: parts, orderBy: { createdAt: 'desc' }, take: 300 })).map(dto)
export async function get(scope: Scope, id: string) {
  const row = await db.warehouseLoad.findFirst({ where: { id, ...seenBy(scope) }, include: parts })
  if (!row) throw ApiError.notFound('Load')
  return dto(row)
}

/* ---------- Who may take goods away ---------- */

export const people = async (sellerId: string): Promise<PersonDto[]> => (await db.warehousePerson.findMany({ where: { sellerId, isActive: true }, orderBy: { createdAt: 'asc' } })).map(({ id, name, phone }) => ({ id, name, phone }))
export async function addPerson(sellerId: string, input: z.infer<typeof personInputSchema>) {
  if ((await people(sellerId)).length >= 50) throw ApiError.conflict('At most 50 people.', 'TOO_MANY')
  await db.warehousePerson.create({ data: { ...input, sellerId } })
  return people(sellerId)
}
export async function removePerson(sellerId: string, id: string) {
  await db.warehousePerson.updateMany({ where: { id, sellerId }, data: { isActive: false } })
  return people(sellerId)
}

/* ---------- The seller asks ---------- */

const OPEN = ['requested', 'loading']
const running = { order: { status: { in: ['active', 'suspended', 'notice_given'] } }, zone: { kind: 'storage' } }
const hasContract = async (sellerId: string, warehouseId: string) => (await db.warehouseContract.count({ where: { sellerId, warehouseId, ...running } })) > 0
/** Asked for by other loads and still in the bins. */
const askedFor = async (tx: Tx, warehouseId: string, productIds: string[]) =>
  (await tx.warehouseLoadLine.findMany({ where: { isPlan: true, productId: { in: productIds }, load: { warehouseId, status: { in: OPEN } } } })).map(({ productId, batchId, planned, loaded }) => ({ productId, batchId, quantity: planned - loaded }))
const sum = (list: { quantity: number }[]) => list.reduce((total, { quantity }) => total + quantity, 0)

/** One load for each place. When it is not enough for all, every place gets its share. Together never more than there is. */
export async function transfer(sellerId: string, actorId: string, { scanId, fromWarehouseId, note, stops }: TransferInput) {
  for (const id of [fromWarehouseId, ...stops.map(({ toWarehouseId }) => toWarehouseId)]) if (!(await hasContract(sellerId, id))) throw ApiError.conflict('You need a running storage contract in both warehouses.', 'CONTRACT_NOT_ACTIVE')
  const ids = [...new Set(stops.flatMap(({ lines }) => lines.map(({ productId }) => productId)))]
  if ((await db.warehouseProduct.count({ where: { id: { in: ids }, sellerId } })) !== ids.length) throw ApiError.validation({ stops: 'Choose only your own products.' })
  const wanted = (stop: TransferInput['stops'][number], productId: string) => sum(stop.lines.filter((line) => line.productId === productId))
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    await lockProducts(tx, ids)
    const free = await freeStock(tx, ids, [fromWarehouseId])
    const asked = await askedFor(tx, fromWarehouseId, ids)
    const shares = new Map(ids.map((id) => {
      const available = free.filter(({ productId }) => productId === id).reduce((total, one) => total + one.free, 0) - sum(asked.filter(({ productId }) => productId === id))
      return [id, fairShares(stops.map((stop) => wanted(stop, id)), Math.max(0, available))] as const
    }))
    const plans = stops.map(({ toWarehouseId }, index) => ({ toWarehouseId, lines: ids.map((productId) => ({ productId, planned: shares.get(productId)![index]! })).filter(({ planned }) => planned > 0) })).filter(({ lines }) => lines.length)
    if (!plans.length) throw ApiError.conflict('Nothing of this is free in that warehouse.', 'NOT_ENOUGH')
    for (const { toWarehouseId, lines } of plans) {
      const load = await tx.warehouseLoad.create({ data: { code: newCode('T'), warehouseId: fromWarehouseId, toWarehouseId, sellerId, note } })
      await tx.warehouseLoadLine.createMany({ data: lines.map((line) => ({ ...line, loadId: load.id, isPlan: true })) })
    }
  })
  tellWarehouse(fromWarehouseId, scanId, 'A seller wants goods moved', `${stops.length} ${stops.length === 1 ? 'place' : 'places'}.`)
  return list({ sellerId })
}

/** Lots to a listed person. More than there is, is refused with the balance. */
export async function release(sellerId: string, actorId: string, { scanId, warehouseId, personId, vehicle, note, lines }: ReleaseInput) {
  if (!(await hasContract(sellerId, warehouseId))) throw ApiError.conflict('You have no running contract in this warehouse.', 'CONTRACT_NOT_ACTIVE')
  const person = await db.warehousePerson.findFirst({ where: { id: personId, sellerId, isActive: true } })
  if (!person) throw ApiError.validation({ personId: 'Choose a person from your list.' })
  const batchIds = [...new Set(lines.map(({ batchId }) => batchId))]
  const batches = await db.warehouseBatch.findMany({ where: { id: { in: batchIds }, product: { sellerId } }, include: { product: true } })
  if (batches.length !== batchIds.length || batchIds.length !== lines.length) throw ApiError.validation({ lines: 'Choose each lot once, and only your own.' })
  const productIds = batches.map(({ productId }) => productId)
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    await lockProducts(tx, productIds)
    const [stock, asked] = await Promise.all([tx.warehouseStock.findMany({ where: { warehouseId, batchId: { in: batchIds }, state: 'good' } }), askedFor(tx, warehouseId, productIds)])
    for (const { batchId, quantity } of lines) {
      const batch = batches.find(({ id }) => id === batchId)!
      const name = `${batch.product.sku}${batch.code && ` ${batch.code}`}`
      if (batch.isBlocked) throw ApiError.conflict(`${name} is blocked by the warehouse.`, 'BATCH_BLOCKED')
      const free = stock.filter((one) => one.batchId === batchId).reduce((total, one) => total + one.quantity - one.reserved, 0) - sum(asked.filter((one) => one.batchId === batchId))
      if (quantity > free) throw ApiError.conflict(`Only ${Math.max(0, free)} of ${name} can be released.`, 'NOT_ENOUGH')
    }
    const load = await tx.warehouseLoad.create({ data: { code: newCode('REL'), warehouseId, sellerId, personId, vehicle, note } })
    await tx.warehouseLoadLine.createMany({ data: lines.map(({ batchId, quantity }) => ({ loadId: load.id, isPlan: true, batchId, productId: batches.find(({ id }) => id === batchId)!.productId, planned: quantity })) })
  })
  tellWarehouse(warehouseId, scanId, 'Goods will be collected', `By ${person.name}.`)
  return list({ sellerId })
}

/* ---------- One step at a time ---------- */

type Work = (tx: Tx, row: Row) => Promise<Prisma.WarehouseLoadUncheckedUpdateInput | void>
/** Locks the products and the load, checks the step, and saves what the work returns. */
async function step(where: Prisma.WarehouseLoadWhereInput, id: string, statuses: readonly LoadState[], work: Work, scan?: { scanId: string; actorId: string }) {
  const seen = await db.warehouseLoad.findFirst({ where: { id, ...where }, include: { lines: true } })
  if (!seen) throw ApiError.notFound('Load')
  await db.$transaction(async (tx) => {
    if (scan && !(await isNewScan(tx, scan.scanId, scan.actorId))) return
    await lockProducts(tx, seen.lines.map(({ productId }) => productId))
    await tx.$queryRaw`SELECT id FROM warehouse_loads WHERE id = ${id}::uuid FOR UPDATE`
    const row = await tx.warehouseLoad.findUniqueOrThrow({ where: { id }, include: parts })
    if (!statuses.includes(row.status as LoadState)) throw ApiError.conflict('This load is at another step now. Please refresh.', 'LOAD_CHANGED')
    const data = await work(tx, row)
    if (data) await tx.warehouseLoad.update({ where: { id }, data })
  })
}

export async function cancel(scope: Scope, actorId: string, id: string, reason: string) {
  let told: WarehouseLoad | undefined
  await step(scope, id, ['requested', 'loading'], async (_tx, row) => {
    if (row.lines.some(({ loaded }) => loaded > 0)) throw ApiError.conflict('Put what is loaded back into the bins first.', 'ALREADY_LOADED')
    told = row
    return { status: 'cancelled', sealNote: reason, closedAt: new Date() }
  })
  await recordAudit(actorId, 'warehousing.load.cancel', 'warehouse_load', id, { reason })
  if (told && 'sellerId' in scope) tellWarehouse(told.warehouseId, `${id}:cancel`, `${told.code} is cancelled`, reason)
  else if (told) tellSeller(told.sellerId, `${id}:cancel`, `${told.code} is cancelled`, reason)
  return get(scope, id)
}

/** The gate: the vehicle, its driver and what it may carry. */
export async function start(warehouseId: string, actorId: string, id: string, { vehicle, driver, phone, maxGrams, isCold, reason }: StartLoad) {
  const plain = (number: string) => number.replace(/[^a-z0-9]/gi, '').toUpperCase()
  await step({ warehouseId }, id, ['requested'], async (_tx, { vehicle: named, lines }) => {
    const isOther = named !== '' && plain(named) !== plain(vehicle)
    if (isOther && !reason) throw ApiError.validation({ vehicle: `The seller named ${named}. Check with them, and write the reason.` })
    if (!isCold && lines.some(({ product }) => product.maxTenths !== null)) throw ApiError.conflict('These goods must stay cold. Choose a cooled vehicle.', 'NEEDS_COLD')
    const grams = gramsOf(lines.map(({ product, planned }) => ({ product, quantity: planned })))
    if (maxGrams && grams > maxGrams) throw ApiError.conflict(`This is ${grams / 1000} kg, and the vehicle carries ${maxGrams / 1000} kg.`, 'TOO_HEAVY')
    return { status: 'loading', vehicle, driver, phone, maxGrams, sealNote: isOther ? `Vehicle ${named} was announced: ${reason}` : '' }
  })
  await recordAudit(actorId, 'warehousing.load.start', 'warehouse_load', id, { vehicle, reason })
  return get({ warehouseId }, id)
}

/** The scanned goods leave the stock of this warehouse now. */
export async function load(warehouseId: string, actorId: string, id: string, { scanId, bin: code, code: item, quantity }: LoadScan) {
  await step({ warehouseId }, id, ['loading'], async (tx, { code: number, toWarehouseId, lines, maxGrams }) => {
    const plans = lines.filter(({ isPlan, product }) => isPlan && isCodeOf(product, item))
    if (!plans.length) throw ApiError.conflict('This product is not on the list.', 'WRONG_ITEM')
    const open = plans.reduce((total, { planned, loaded }) => total + planned - loaded, 0)
    if (quantity > open) throw ApiError.conflict(`Only ${open} more belong on this vehicle.`, 'TOO_MANY')
    const { product, productId } = plans[0]!
    const grams = gramsOf(lines.filter(({ isPlan }) => !isPlan).map((line) => ({ product: line.product, quantity: line.loaded }))) + quantity * product.unitGrams
    if (maxGrams && grams > maxGrams) throw ApiError.conflict('This is too heavy for the vehicle.', 'TOO_HEAVY')
    const lots = plans.flatMap(({ batchId }) => batchId ?? [])
    const found = await tx.warehouseStock.findMany({ where: { warehouseId, productId, state: 'good', quantity: { gt: 0 }, bin: { code } }, include: { batch: true } })
    // Expired goods may go back to their owner, but not to another warehouse.
    const rows = found.filter(({ batchId, batch }) => (toWarehouseId ? isSellable(batch) : lots.includes(batchId) && !batch.isBlocked))
      .sort((a, b) => (a.batch.expiresOn?.getTime() ?? Infinity) - (b.batch.expiresOn?.getTime() ?? Infinity) || 0)
      // A lot gives no more than was asked of it.
      .map((row) => {
        const plan = plans.find(({ batchId }) => batchId === row.batchId)
        return plan ? { ...row, quantity: Math.min(row.quantity, row.reserved + plan.planned - plan.loaded) } : row
      })
    for (const { batchId, quantity: part } of await takeOut(tx, rows, quantity, { warehouseId, productId, state: 'good', reason: 'loaded', note: number, actorId })) {
      const key = { loadId_batchId_isPlan: { loadId: id, batchId, isPlan: false } }
      await tx.warehouseLoadLine.upsert({ where: key, create: { loadId: id, batchId, isPlan: false, productId, loaded: part }, update: { loaded: { increment: part } } })
      const plan = plans.find((one) => one.batchId === batchId) ?? plans[0]!
      await tx.warehouseLoadLine.update({ where: { id: plan.id }, data: { loaded: { increment: part } } })
    }
  }, { scanId, actorId })
  return get({ warehouseId }, id)
}

/** The doors are closed. A release is finished here, a transfer is on the road. */
export async function leave(warehouseId: string, actorId: string, id: string, { seal, grams }: z.infer<typeof leaveSchema>) {
  let told: Row | undefined
  await step({ warehouseId }, id, ['loading'], async (_tx, row) => {
    if (!row.lines.some(({ loaded }) => loaded > 0)) throw ApiError.conflict('Nothing is loaded yet.', 'NOTHING_LOADED')
    if (row.maxGrams && grams > row.maxGrams) throw ApiError.conflict('This is too heavy for the vehicle.', 'TOO_HEAVY')
    told = row
    const leftAt = new Date()
    return { seal, grams, leftAt, ...(row.toWarehouseId ? { status: 'in_transit' } : { status: 'closed', closedAt: leftAt }) }
  })
  await recordAudit(actorId, 'warehousing.load.leave', 'warehouse_load', id, { seal })
  if (told) {
    tellSeller(told.sellerId, `${id}:left`, `${told.code} has left`, `${told.vehicle}, ${told.driver}.`)
    if (told.toWarehouseId) tellWarehouse(told.toWarehouseId, `${id}:left`, 'A transfer is on its way to you', `${told.code}, ${told.vehicle}.`)
  }
  return get({ warehouseId }, id)
}

/** The seal must be the one from the start. Another one needs a reason, and everything is counted anyway. */
export async function arrive(warehouseId: string, actorId: string, id: string, { seal, reason }: z.infer<typeof arriveSchema>) {
  await step({ toWarehouseId: warehouseId }, id, ['in_transit'], async (_tx, row) => {
    const isOther = row.seal.trim().toUpperCase() !== seal.trim().toUpperCase()
    if (isOther && reason.length < 3) throw ApiError.validation({ reason: 'This is not the seal it left with. Write the reason.' })
    return { status: 'arrived', arrivedAt: new Date(), ...(isOther ? { sealNote: [row.sealNote, `Seal ${seal} on arrival: ${reason}`].filter(Boolean).join(' ') } : {}) }
  })
  await recordAudit(actorId, 'warehousing.load.arrive', 'warehouse_load', id, { seal, reason })
  return get({ warehouseId }, id)
}

/** Closed only when every item is received, refused and brought back, or lost. */
async function closeWhenDone(tx: Tx, id: string) {
  const row = await tx.warehouseLoad.findUniqueOrThrow({ where: { id }, include: parts })
  const cargo = row.lines.filter(({ isPlan }) => !isPlan)
  return cargo.every((line) => onWay(line) === 0 && line.refused === line.returned) ? { status: 'closed', closedAt: new Date() } : undefined
}
async function tellClosed(id: string) {
  const row = await db.warehouseLoad.findUniqueOrThrow({ where: { id }, include: parts })
  if (row.status !== 'closed') return
  const lost = row.lines.reduce((total, line) => total + line.lost, 0)
  tellSeller(row.sellerId, `${id}:closed`, `${row.code} is finished`, lost ? `${lost} did not arrive. Read the reason in Warehousing.` : 'Everything is accounted for.')
  later('trying the held orders again', () => retryHeld(row.sellerId))
}

/** One item at the other end: into a bin there, refused, or not on the vehicle. */
export async function unload(warehouseId: string, actorId: string, id: string, { scanId, lineId, result, quantity, bin: code, note }: Unload) {
  await step({ toWarehouseId: warehouseId }, id, ['arrived'], async (tx, row) => {
    const line = row.lines.find((one) => one.id === lineId && !one.isPlan)
    if (!line) throw ApiError.notFound('Item')
    if (quantity > onWay(line)) throw ApiError.conflict(`Only ${onWay(line)} are left on the vehicle.`, 'TOO_MANY')
    if (result === 'received') {
      const bin = await binFor(tx, warehouseId, code!, line.product, quantity)
      await post(tx, { warehouseId, productId: line.productId, batchId: line.batchId!, state: 'good', toBinId: bin.id, quantity, reason: 'unloaded', note: row.code, actorId })
    }
    await tx.warehouseLoadLine.update({ where: { id: lineId }, data: { [result]: { increment: quantity }, ...(note ? { note: [line.note, note].filter(Boolean).join('; ') } : {}) } })
    return closeWhenDone(tx, id)
  }, { scanId, actorId })
  await tellClosed(id)
  return get({ warehouseId }, id)
}

/** Back into a bin where it came from: before the vehicle left, or what the other warehouse refused. */
export async function putBack(warehouseId: string, actorId: string, id: string, { scanId, lineId, quantity, bin: code }: z.infer<typeof loadReturnSchema>) {
  await step({ warehouseId }, id, ['loading', 'arrived'], async (tx, row) => {
    const line = row.lines.find((one) => one.id === lineId && !one.isPlan)
    if (!line) throw ApiError.notFound('Item')
    const isLoading = row.status === 'loading'
    const open = isLoading ? line.loaded : line.refused - line.returned
    if (quantity > open) throw ApiError.conflict(`Only ${open} can be put back.`, 'TOO_MANY')
    const bin = await binFor(tx, warehouseId, code, line.product, quantity)
    await post(tx, { warehouseId, productId: line.productId, batchId: line.batchId!, state: 'good', toBinId: bin.id, quantity, reason: 'put_back', note: row.code, actorId })
    if (!isLoading) {
      await tx.warehouseLoadLine.update({ where: { id: lineId }, data: { returned: { increment: quantity } } })
      return closeWhenDone(tx, id)
    }
    const plan = row.lines.find((one) => one.isPlan && one.productId === line.productId && (one.batchId === null || one.batchId === line.batchId))!
    for (const one of [line, plan]) await tx.warehouseLoadLine.update({ where: { id: one.id }, data: { loaded: { increment: -quantity } } })
  }, { scanId, actorId })
  await tellClosed(id)
  return get({ warehouseId }, id)
}
