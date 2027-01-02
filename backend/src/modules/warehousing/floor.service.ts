import type { z } from 'zod'
import type { BoardDto, DispatchDto, dispatchInputSchema, HandOver, outcomeSchema, PackInput, PickListDto, PickScan, shortPickSchema } from '@contracts/warehousing'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, newCode, tellSeller } from './common'
import { find, get, hold, move, parts, type Row } from './orders.service'
import { isWeightRight, picksFrom } from './rules'
import { list as shelvesOf } from './shelves.service'
import { freeStock, isCodeOf, isNewScan, lockProducts, post } from './stock'

/** The work on the floor: pick, pack and hand over. */

/* ---------- Pick ---------- */

type ListRow = Prisma.WarehousePickListGetPayload<{ include: { orders: { include: typeof parts } } }>
const isPicked = (row: Row) => row.lines.every(({ id, quantity }) => row.allocations.filter(({ lineId }) => lineId === id).reduce((sum, { picked, returned }) => sum + picked - returned, 0) === quantity)

const listDto = ({ id, code, pickerName, createdAt, orders }: ListRow): PickListDto => {
  const open = orders.filter(({ order }) => order.status === 'picking')
  return {
    id, code, picker: pickerName, createdAt: createdAt.toISOString(), orders: open.map((row) => ({ id: row.orderId, externalId: row.externalId, isUrgent: row.isUrgent, isPicked: isPicked(row) })),
    lines: open.flatMap((row) => row.allocations.filter(({ isOpen }) => isOpen).map((one) => {
      const { product } = row.lines.find((line) => line.id === one.lineId)!
      return { allocationId: one.id, orderId: row.orderId, externalId: row.externalId, bin: one.stock.bin.code, sku: product.sku, name: product.name, batch: one.batch.code, quantity: one.quantity, picked: one.picked }
    })).sort((a, b) => a.bin.localeCompare(b.bin)),
  }
}
const include = { orders: { include: parts } } as const
export async function pickLists(warehouseId: string) {
  const ids = [...new Set((await db.warehouseOrder.findMany({ where: { warehouseId, pickListId: { not: null }, order: { status: 'picking' } } })).map(({ pickListId }) => pickListId!))]
  return (await db.warehousePickList.findMany({ where: { id: { in: ids } }, include, orderBy: { createdAt: 'asc' } })).map(listDto)
}
export async function pickList(warehouseId: string, id: string) {
  const row = await db.warehousePickList.findFirst({ where: { id, warehouseId }, include })
  if (!row) throw ApiError.notFound('Pick list')
  return listDto(row)
}

/** One walk for some orders. An order that somebody else took a moment ago is left out. */
export async function startPicking(warehouseId: string, picker: { id: string; name: string }, orderIds: string[]) {
  if ((await db.warehouseOrder.count({ where: { warehouseId, orderId: { in: orderIds } } })) !== new Set(orderIds).size) throw ApiError.notFound('Order')
  const { id } = await db.warehousePickList.create({ data: { warehouseId, code: newCode('PL'), pickerId: picker.id, pickerName: picker.name } })
  let started = 0
  for (const orderId of new Set(orderIds)) {
    await move({ id: orderId, to: 'picking', actorId: picker.id, save: async () => ({ pickListId: id }) }).then(() => started++).catch(alreadyMoved)
  }
  if (!started) {
    await db.warehousePickList.deleteMany({ where: { id } })
    throw ApiError.conflict('These orders were just taken by someone else.', 'ALREADY_TAKEN')
  }
  return pickList(warehouseId, id)
}

async function allocationOf(warehouseId: string, listId: string, allocationId: string) {
  const allocation = await db.warehouseAllocation.findFirst({ where: { id: allocationId, order: { warehouseId, pickListId: listId } }, include: { order: true, stock: { include: { bin: true, product: true } } } })
  if (!allocation) throw ApiError.notFound('Item')
  return allocation
}
const stillOpen = async (tx: Prisma.TransactionClient, id: string) => {
  const now = await tx.warehouseAllocation.findUniqueOrThrow({ where: { id } })
  if (!now.isOpen) throw ApiError.conflict('This item is no longer on your list. Please refresh.', 'LIST_CHANGED')
  return now
}

/** The bin and the product must both be the right ones. */
export async function pick(warehouseId: string, actorId: string, listId: string, { scanId, allocationId, bin, code, quantity }: PickScan) {
  const { orderId, stock } = await allocationOf(warehouseId, listId, allocationId)
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    if (stock.bin.code !== bin) throw ApiError.conflict(`Wrong bin. Go to ${stock.bin.code}.`, 'WRONG_BIN')
    if (!isCodeOf(stock.product, code)) throw ApiError.conflict(`Wrong product. Take ${stock.product.sku}.`, 'WRONG_ITEM')
    await lockProducts(tx, [stock.productId])
    const now = await stillOpen(tx, allocationId)
    if (quantity > now.quantity - now.picked) throw ApiError.conflict(`Only ${now.quantity - now.picked} are needed.`, 'TOO_MANY')
    await post(tx, { warehouseId, productId: stock.productId, batchId: stock.batchId, state: 'good', fromBinId: stock.binId, quantity, reason: 'picked', orderId, actorId, isReserved: true })
    await tx.warehouseAllocation.update({ where: { id: allocationId }, data: { picked: { increment: quantity } } })
  })
  return pickList(warehouseId, listId)
}

/** The item is not in the bin. Other bins are used when they have enough, otherwise the order waits. The bin must be counted. */
export async function shortPick(warehouseId: string, actorId: string, listId: string, { scanId, allocationId }: z.infer<typeof shortPickSchema>) {
  const { orderId, lineId, stock } = await allocationOf(warehouseId, listId, allocationId)
  const problem = `${stock.product.sku} is missing in bin ${stock.bin.code}.`
  const isShort = await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return false
    await lockProducts(tx, [stock.productId])
    const { quantity, picked } = await stillOpen(tx, allocationId)
    const missing = quantity - picked
    if (!missing) throw ApiError.conflict('This item is already picked.', 'ALREADY_PICKED')
    await tx.warehouseStock.update({ where: { id: stock.id }, data: { reserved: { increment: -missing } } })
    await tx.warehouseAllocation.update({ where: { id: allocationId }, data: { isOpen: false } })
    await tx.warehouseCountTask.create({ data: { warehouseId, binId: stock.binId, productId: stock.productId, reason: `Short pick: ${missing} missing` } })
    const picks = picksFrom([{ lineId, productId: stock.productId, quantity: missing }], await freeStock(tx, [stock.productId], [warehouseId]))
    for (const one of picks ?? []) {
      await tx.warehouseStock.update({ where: { id: one.stockId }, data: { reserved: { increment: one.quantity } } })
      await tx.warehouseAllocation.create({ data: { ...one, orderId } })
    }
    return !picks
  })
  if (isShort) await hold(orderId, problem, 'warehouse', actorId)
  return pickList(warehouseId, listId)
}

/* ---------- Pack ---------- */

/** Checks the order once more. A parcel cannot close with an item missing or too many. */
export async function pack(warehouseId: string, actorId: string, id: string, { parcels, isWeightChecked }: PackInput) {
  await find({ warehouseId }, id)
  await move({
    id, to: 'packed', actorId,
    save: async (tx, row) => {
      if (!isPicked(row)) throw ApiError.conflict('Not everything is picked yet.', 'NOT_PICKED')
      // Picked before its batch was blocked. Cancelling is the way to put it back.
      const blocked = row.allocations.find(({ batch, picked, returned }) => batch.isBlocked && picked > returned)
      if (blocked) throw ApiError.conflict(`Batch ${blocked.batch.code} is blocked. Do not send it. Cancel this order and put its items back.`, 'BATCH_BLOCKED')
      const packed = new Map<string, number>()
      const boxes = parcels.map(({ box, grams, items }) => ({
        orderId: id, code: newCode('P'), box, grams,
        items: items.map(({ code, quantity }) => {
          const product = row.lines.find((line) => isCodeOf(line.product, code))?.product
          if (!product) throw ApiError.conflict(`${code} does not belong to this order.`, 'WRONG_ITEM')
          packed.set(product.id, (packed.get(product.id) ?? 0) + quantity)
          return { sku: product.sku, quantity }
        }),
      }))
      for (const { product, quantity } of row.lines) {
        const inside = packed.get(product.id) ?? 0
        if (inside !== quantity) throw ApiError.conflict(`${product.sku}: ${inside} packed, but the order has ${quantity}.`, inside < quantity ? 'ITEM_MISSING' : 'ITEM_EXTRA')
      }
      const weights = row.lines.map(({ product, quantity }) => ({ unitGrams: product.unitGrams, quantity }))
      if (!isWeightChecked && !isWeightRight(parcels.reduce((sum, { grams }) => sum + grams, 0), weights)) {
        throw ApiError.conflict('The weight does not fit the items. Check the parcel, and then confirm the weight.', 'CHECK_WEIGHT')
      }
      await tx.warehouseParcel.createMany({ data: boxes })
    },
  })
  return get({ warehouseId }, id)
}

/* ---------- Dispatch ---------- */

const loaded = { parcels: { include: { order: true } } } as const
const dispatchDto = (row: Prisma.WarehouseDispatchGetPayload<{ include: typeof loaded }>): DispatchDto => ({
  id: row.id, code: row.code, carrier: row.carrier, vehicle: row.vehicle, seal: row.seal, handedTo: row.handedTo, handedAt: row.handedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
  parcels: row.parcels.map(({ id, code, order, grams }) => ({ id, code, externalId: order.externalId, city: order.shipCity, grams })),
})
async function findDispatch(warehouseId: string, id: string) {
  const row = await db.warehouseDispatch.findFirst({ where: { id, warehouseId }, include: loaded })
  if (!row) throw ApiError.notFound('Dispatch list')
  return row
}
export const dispatches = async (warehouseId: string) => (await db.warehouseDispatch.findMany({ where: { warehouseId }, include: loaded, orderBy: { createdAt: 'desc' }, take: 100 })).map(dispatchDto)
export async function openDispatch(warehouseId: string, actorId: string, input: z.infer<typeof dispatchInputSchema>) {
  const { id } = await db.warehouseDispatch.create({ data: { ...input, warehouseId, code: newCode('D'), createdBy: actorId } })
  return dispatchDto(await findDispatch(warehouseId, id))
}

const lockDispatch = async (tx: Prisma.TransactionClient, id: string) => {
  await tx.$queryRaw`SELECT id FROM warehouse_dispatches WHERE id = ${id}::uuid FOR UPDATE`
  if ((await tx.warehouseDispatch.findUniqueOrThrow({ where: { id } })).handedAt) throw ApiError.conflict('This list was already handed over.', 'ALREADY_HANDED_OVER')
}

/** Puts a parcel on the list. Scanning it again changes nothing. */
export async function load(warehouseId: string, id: string, code: string) {
  await findDispatch(warehouseId, id)
  const parcel = await db.warehouseParcel.findFirst({ where: { code: code.toUpperCase(), order: { warehouseId } }, include: { order: { include: { order: true } } } })
  if (!parcel) throw ApiError.conflict('There is no parcel with this number here.', 'NO_SUCH_PARCEL')
  await db.$transaction(async (tx) => {
    await lockDispatch(tx, id)
    const { count } = await tx.warehouseParcel.updateMany({ where: { id: parcel.id, OR: [{ dispatchId: null }, { dispatchId: id }], order: { order: { status: 'packed' } } }, data: { dispatchId: id } })
    if (!count) throw ApiError.conflict(parcel.order.order.status === 'packed' ? 'This parcel is on another list.' : 'This order was stopped. Do not send the parcel.', 'NOT_LOADABLE')
  })
  return dispatchDto(await findDispatch(warehouseId, id))
}
export async function unload(warehouseId: string, id: string, parcelId: string) {
  await findDispatch(warehouseId, id)
  await db.$transaction(async (tx) => {
    await lockDispatch(tx, id)
    await tx.warehouseParcel.updateMany({ where: { id: parcelId, dispatchId: id }, data: { dispatchId: null } })
  })
  return dispatchDto(await findDispatch(warehouseId, id))
}

/** The carrier takes the parcels. Only complete orders leave, and both sides counted the same number. */
export async function handOver(warehouseId: string, actorId: string, id: string, { parcels: counted, handedTo, seal }: HandOver) {
  await findDispatch(warehouseId, id)
  await db.$transaction(async (tx) => {
    await lockDispatch(tx, id)
    const { parcels } = await tx.warehouseDispatch.findUniqueOrThrow({ where: { id }, include: loaded })
    if (parcels.length !== counted) throw ApiError.conflict(`Scanned: ${parcels.length}. Counted: ${counted}. Count the parcels again.`, 'COUNT_DIFFERS')
    const rest = await tx.warehouseParcel.findMany({ where: { orderId: { in: parcels.map(({ orderId }) => orderId) } }, include: { order: true } })
    const apart = rest.find(({ dispatchId }) => dispatchId !== id)
    if (apart) throw ApiError.conflict(`Order ${apart.order.externalId} has another parcel, ${apart.code}. Scan it too.`, 'PARCEL_MISSING')
    await tx.warehouseDispatch.update({ where: { id }, data: { handedTo, seal, handedAt: new Date() } })
  })
  await settleHandedOver(actorId, id)
  return dispatchDto(await findDispatch(warehouseId, id))
}
/** The list is signed first and the orders follow. When the server stopped in between, the sweep does the rest. */
export async function settleHandedOver(actorId?: string, dispatchId?: string) {
  const parcels = await db.warehouseParcel.findMany({ where: { dispatchId: dispatchId ?? { not: null }, order: { order: { status: 'packed' } } }, include: { dispatch: true, order: true }, take: 500 })
  const gone = new Map(parcels.filter(({ dispatch }) => dispatch?.handedAt).map(({ orderId, dispatch, order }) => [orderId, { dispatch: dispatch!, order }]))
  for (const [id, { dispatch, order }] of gone) {
    await move({ id, to: 'dispatched', actorId: actorId ?? dispatch.createdBy, reason: `${dispatch.carrier}, ${dispatch.code}` })
      .then(() => tellSeller(order.sellerId, id, `Order ${order.externalId} is on its way`, dispatch.carrier)).catch(alreadyMoved)
  }
}

export async function outcome(warehouseId: string, actorId: string, id: string, { outcome: to, note }: z.infer<typeof outcomeSchema>) {
  const { sellerId, externalId } = await find({ warehouseId }, id)
  await move({ id, to, actorId, reason: note, save: async () => ({ proof: note }) })
  tellSeller(sellerId, id, to === 'delivered' ? `Order ${externalId} was delivered` : `Order ${externalId} is coming back`, note)
  return get({ warehouseId }, id)
}

/* ---------- What waits ---------- */

export async function board(warehouseId: string): Promise<BoardDto> {
  const orders = (status: string) => db.warehouseOrder.count({ where: { warehouseId, order: { status } } })
  const [enquiries, arrivals, toPutAway, onHold, toPick, toPack, toDispatch, toCount, back, returns, counts, loads, jobs, alarms, shelves] = await Promise.all([
    db.warehouseContract.count({ where: { warehouseId, order: { status: 'enquiry' } } }), db.warehouseInbound.count({ where: { warehouseId, order: { status: { in: ['planned', 'arrived', 'checking'] } } } }),
    db.warehouseInbound.count({ where: { warehouseId, order: { status: 'put_away' } } }), orders('on_hold'), orders('allocated'), orders('picking'), orders('packed'), db.warehouseCountTask.count({ where: { warehouseId, closedAt: null } }),
    db.warehouseAllocation.findMany({ where: { picked: { gt: 0 }, order: { warehouseId, order: { status: { in: ['cancelled', 'returning'] } } } } }),
    // What the seller decided, and parcels nobody knows.
    db.warehouseReturn.count({ where: { warehouseId, doneAt: null, OR: [{ grade: 'unknown' }, { decision: { not: '' } }] } }), db.warehouseCount.count({ where: { warehouseId, closedAt: null } }),
    db.warehouseLoad.count({ where: { OR: [{ warehouseId, status: { in: ['requested', 'loading'] } }, { toWarehouseId: warehouseId, status: { in: ['in_transit', 'arrived'] } }] } }),
    db.warehouseJob.count({ where: { warehouseId, status: { in: ['requested', 'approved'] } } }), db.warehouseAlarm.count({ where: { warehouseId, closedAt: null } }), shelvesOf(warehouseId),
  ])
  return { enquiries, arrivals, toPutAway, onHold, toPick, toPack, toDispatch, toCount, toPutBack: new Set(back.filter(({ picked, returned }) => picked > returned).map(({ orderId }) => orderId)).size, returns, counts, loads, jobs, alarms, refills: shelves.filter(({ refill }) => refill).length }
}
