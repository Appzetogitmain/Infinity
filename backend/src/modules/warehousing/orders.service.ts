import type { z } from 'zod'
import { IMPORT_ROWS, type ImportResult, type OrderDto, type OrderInput, type OrderState, type putBackSchema, type ShipTo } from '@contracts/warehousing'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import type { Prisma, WarehouseSeller } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, history, later, module, tellSeller, tellWarehouse, type Tx } from './common'
import { chooseWarehouse, nearness, readOrders, splitOver, type Need } from './rules'
import { binFor, freeStock, isNewScan, lockProducts, post } from './stock'
import { orderFlow as flow } from './warehousing.flow'

/** Orders of a seller's customers: in, stock reserved, changed, held, cancelled, and back into the bins. */

export type Scope = { sellerId: string } | { warehouseId: string }
export const parts = {
  order: { include: { events: true } }, seller: true, warehouse: true, lines: { include: { product: true } }, allocations: { include: { batch: true, stock: { include: { bin: true } } } }, parcels: { include: { dispatch: true } },
} as const satisfies Prisma.WarehouseOrderInclude
export type Row = Prisma.WarehouseOrderGetPayload<{ include: typeof parts }>
export const statusOf = (row: Row) => row.order.status as OrderState

export async function find(scope: Partial<{ sellerId: string; warehouseId: string }>, id: string) {
  const row = await db.warehouseOrder.findFirst({ where: { orderId: id, ...scope }, include: parts })
  if (!row) throw ApiError.notFound('Order')
  return row
}

const out = (allocations: { picked: number; returned: number }[]) => allocations.reduce((sum, { picked, returned }) => sum + picked - returned, 0)
/** Stopped or coming back: what was taken out has to go into bins again. What comes back gets a grade first, see returns.service.ts. */
const goesBack = (status: string) => status === 'cancelled' || status === 'returning'

export const dto = (row: Row): OrderDto => {
  const lineOf = (id: string) => row.lines.find((line) => line.id === id)!.product
  return {
    id: row.orderId, status: statusOf(row), channel: row.channel, externalId: row.externalId, sellerName: row.seller.businessName, warehouse: row.warehouse && { id: row.warehouse.id, name: row.warehouse.name },
    shipTo: { name: row.shipName, phone: row.shipPhone, address: row.shipAddress, city: row.shipCity, state: row.shipState, pincode: row.shipPincode }, isUrgent: row.isUrgent, canSplit: row.canSplit, splitFrom: row.splitFrom, note: row.note,
    holdReason: statusOf(row) === 'on_hold' ? row.holdReason : '', heldFor: statusOf(row) === 'on_hold' ? (row.heldFor as OrderDto['heldFor']) : '',
    lines: row.lines.map(({ id, product, quantity }) => ({ id, sku: product.sku, barcode: product.barcode, name: product.name, quantity, picked: out(row.allocations.filter(({ lineId }) => lineId === id)) })),
    toPutBack: goesBack(row.order.status)
      ? row.allocations.filter((one) => one.picked > one.returned).map((one) => ({ allocationId: one.id, sku: lineOf(one.lineId).sku, name: lineOf(one.lineId).name, batch: one.batch.code, bin: one.stock.bin.code, quantity: one.picked - one.returned }))
      : [],
    parcels: row.parcels.map(({ id, code, box, grams, items, dispatchId }) => ({ id, code, box, grams, items: items as OrderDto['parcels'][number]['items'], dispatchId })),
    carrier: row.parcels.find(({ dispatch }) => dispatch?.handedAt)?.dispatch?.carrier ?? '', proof: row.proof, createdAt: row.createdAt.toISOString(), history: history(row.order.events),
  }
}
export const get = async (scope: Scope, id: string) => dto(await find(scope, id))
export async function list(scope: Scope, status?: OrderState) {
  const rows = await db.warehouseOrder.findMany({ where: { ...scope, ...(status ? { order: { status } } : {}) }, include: parts, orderBy: { createdAt: 'desc' }, take: 500 })
  return rows.map(dto).sort((a, b) => Number(isPressing(b)) - Number(isPressing(a)))
}
/** An urgent order is first in the list until it has left the warehouse. */
const isPressing = ({ isUrgent, status }: OrderDto) => isUrgent && ['received', 'on_hold', 'allocated', 'picking', 'packed'].includes(status)

type Move = { id: string; to: OrderState; actorId?: string; reason?: string; save?: (tx: Tx, row: Row) => Promise<Prisma.WarehouseOrderUncheckedUpdateInput | void> }
/** Changes the status. `save` sees the order as it is at that moment, throws to refuse, and returns what else changes. */
export const move = ({ id, to, actorId, reason, save }: Move) =>
  changeOrderStatus({
    module, flow, id, to, actorId, reason,
    alsoSave: async (tx) => {
      const data = await save?.(tx, await tx.warehouseOrder.findUniqueOrThrow({ where: { orderId: id }, include: parts }))
      if (data) await tx.warehouseOrder.update({ where: { orderId: id }, data })
    },
  })

/* ---------- In ---------- */

/** The seller's own number is the key, so the same order sent twice is one order. Says whether it was new. */
async function save(seller: WarehouseSeller, { channel, externalId, shipTo, isUrgent, canSplit, note, lines }: OrderInput) {
  const products = await db.warehouseProduct.findMany({ where: { sellerId: seller.id, sku: { in: lines.map(({ sku }) => sku) }, isActive: true } })
  const unknown = lines.find(({ sku }) => !products.some((product) => product.sku === sku))
  if (unknown) throw ApiError.validation({ lines: `The SKU "${unknown.sku}" is not one of your active products.` })
  let isNew = false
  const { id } = await createOrder({
    module, flow, customerId: seller.accountId, totalPaise: 0, idempotencyKey: `warehousing:${channel}:${externalId}`,
    alsoSave: async (tx, order) => {
      isNew = true
      await tx.warehouseOrder.create({
        data: {
          orderId: order.id, sellerId: seller.id, channel, externalId, isUrgent, canSplit, note, shipName: shipTo.name, shipPhone: shipTo.phone, shipAddress: shipTo.address, shipCity: shipTo.city, shipState: shipTo.state, shipPincode: shipTo.pincode,
        },
      })
      await tx.warehouseOrderLine.createMany({ data: lines.map(({ sku, quantity }) => ({ orderId: order.id, productId: products.find((product) => product.sku === sku)!.id, quantity })) })
    },
  })
  return { id, isNew }
}

export async function create(seller: WarehouseSeller, input: OrderInput) {
  const { id, isNew } = await save(seller, input)
  if (isNew) await allocate(id)
  return get({ sellerId: seller.id }, id)
}

export async function importOrders(seller: WarehouseSeller, channel: string, csv: string): Promise<ImportResult> {
  const products = await db.warehouseProduct.findMany({ where: { sellerId: seller.id, isActive: true } })
  const { orders, errors, rows } = readOrders(channel, csv, new Set(products.map(({ sku }) => sku)))
  if (rows > IMPORT_ROWS) throw ApiError.validation({ csv: `Send at most ${IMPORT_ROWS} rows at once.` })
  const fresh: string[] = []
  let repeated = 0
  for (const { row, input } of orders) {
    try {
      const { id, isNew } = await save(seller, input)
      if (isNew) fresh.push(id)
      else repeated++
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      errors.push({ row, orderId: input.externalId, problem: Object.values(error.fieldErrors ?? {})[0] ?? error.message })
    }
  }
  // The answer does not wait for this. What is left over is done by the sweep.
  later('reserving stock for imported orders', async () => {
    for (const id of fresh) await allocate(id)
  })
  return { created: fresh.length, repeated, errors: errors.sort((a, b) => a.row - b.row) }
}

/* ---------- Reserving stock ---------- */

const needsOf = (row: Row): Need[] =>
  row.lines.map(({ id, productId, quantity }) => ({ lineId: id, productId, quantity: quantity - out(row.allocations.filter(({ lineId }) => lineId === id)) })).filter(({ quantity }) => quantity > 0)

/** Gives back what is promised and not picked yet. The row stays as history. */
async function release(tx: Tx, row: Row) {
  const open = row.allocations.filter(({ isOpen }) => isOpen)
  await lockProducts(tx, open.map(({ stock }) => stock.productId))
  // Read again behind the lock: an item can have been picked a moment ago.
  for (const { id, stockId, quantity, picked } of await tx.warehouseAllocation.findMany({ where: { id: { in: open.map((one) => one.id) }, isOpen: true } })) {
    if (quantity > picked) await tx.warehouseStock.update({ where: { id: stockId }, data: { reserved: { increment: picked - quantity } } })
    await tx.warehouseAllocation.update({ where: { id }, data: { isOpen: false } })
  }
}

/** Gives a part of an order to another warehouse, as an order of its own. Both change together or not at all. */
async function splitOff(row: Row, lines: Need[], part: number) {
  const externalId = `${row.externalId}/${part}`
  const { id } = await createOrder({
    module, flow, customerId: row.seller.accountId, totalPaise: 0, idempotencyKey: `warehousing.split:${row.orderId}:${part}`,
    alsoSave: async (tx, order) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${row.orderId}::uuid FOR UPDATE`
      const now = await tx.warehouseOrder.findUniqueOrThrow({ where: { orderId: row.orderId }, include: { order: true, lines: true } })
      if (!['received', 'on_hold'].includes(now.order.status)) throw ApiError.conflict('This order was changed.', 'ORDER_CHANGED')
      await tx.warehouseOrder.create({
        data: {
          orderId: order.id, sellerId: row.sellerId, channel: row.channel, externalId, isUrgent: row.isUrgent, canSplit: false, splitFrom: row.externalId, note: row.note, shipName: now.shipName, shipPhone: now.shipPhone, shipAddress: now.shipAddress,
          shipCity: now.shipCity, shipState: now.shipState, shipPincode: now.shipPincode,
        },
      })
      for (const { lineId, productId, quantity } of lines) {
        const line = now.lines.find(({ id }) => id === lineId)
        if (!line || line.quantity < quantity) throw ApiError.conflict('This order was changed.', 'ORDER_CHANGED')
        await tx.warehouseOrderLine.create({ data: { orderId: order.id, productId, quantity } })
        if (line.quantity === quantity) await tx.warehouseOrderLine.deleteMany({ where: { id: lineId } })
        else await tx.warehouseOrderLine.update({ where: { id: lineId }, data: { quantity: { increment: -quantity } } })
      }
      await tx.warehouseOrder.update({ where: { orderId: row.orderId }, data: { canSplit: false } })
    },
  })
  return id
}
/** The other parts, when no warehouse has everything but together they do. */
async function split(row: Row, warehouses: string[]) {
  // What was already reserved or picked once stays together.
  if (!row.canSplit || row.allocations.length || warehouses.length < 2) return []
  const needs = needsOf(row)
  const free = await freeStock(db, needs.map(({ productId }) => productId), warehouses)
  if (chooseWarehouse(needs, free, warehouses)) return []
  const [, ...others] = splitOver(needs, free, warehouses) ?? []
  const ids: string[] = []
  for (const [index, { lines }] of others.entries()) ids.push(await splitOff(row, lines, index + 2))
  return ids
}

const SHORT = 'NOT_ENOUGH_STOCK'
/** Promises stock to an order, or puts it on hold with the reason. Two orders never get the same item. */
export async function allocate(id: string, actorId?: string) {
  const row = await db.warehouseOrder.findUniqueOrThrow({ where: { orderId: id }, include: parts })
  if (!['received', 'on_hold'].includes(row.order.status)) return
  const contracts = await db.warehouseContract.findMany({ where: { sellerId: row.sellerId, zone: { kind: 'storage' }, order: { status: { in: ['active', 'suspended', 'notice_given'] } } }, include: { warehouse: true } })
  // Items that were picked already are on a table there, so the rest comes from the same building.
  const pinned = out(row.allocations) ? row.warehouseId : null
  const to = { pincode: row.shipPincode, city: row.shipCity, state: row.shipState }
  const warehouses = pinned ? [pinned] : [...new Map(contracts.map(({ warehouse }) => [warehouse.id, warehouse])).values()].sort((a, b) => nearness(a, to) - nearness(b, to)).map((one) => one.id)
  const others = await split(row, warehouses).catch((error: unknown) => { alreadyMoved(error); return [] })
  try {
    if (!warehouses.length) throw ApiError.conflict('You have no running storage contract.', SHORT)
    await move({
      id, to: 'allocated', actorId,
      save: async (tx, now) => {
        const needs = needsOf(now)
        await lockProducts(tx, needs.map(({ productId }) => productId))
        const free = await freeStock(tx, needs.map(({ productId }) => productId), warehouses)
        const choice = chooseWarehouse(needs, free, warehouses)
        if (!choice) {
          const short = needs.filter((need) => !warehouses.some((warehouse) => chooseWarehouse([need], free, [warehouse])))
          const names = short.map(({ lineId }) => now.lines.find((line) => line.id === lineId)!.product.sku)
          throw ApiError.conflict(names.length ? `Not enough stock of ${names.join(', ')}.` : 'No single warehouse has everything for this order.', SHORT)
        }
        for (const pick of choice.picks) {
          await tx.warehouseStock.update({ where: { id: pick.stockId }, data: { reserved: { increment: pick.quantity } } })
          await tx.warehouseAllocation.create({ data: { ...pick, orderId: id } })
        }
        // The oldest contract there pays for the work.
        const contract = contracts.filter((one) => one.warehouseId === choice.warehouseId).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0]
        return { warehouseId: choice.warehouseId, contractId: contract?.orderId ?? row.contractId, holdReason: '', heldFor: '', pickListId: null }
      },
    })
  } catch (error) {
    if (error instanceof ApiError && error.code === SHORT) await hold(id, error.message, 'seller', actorId)
    else alreadyMoved(error)
  }
  for (const other of others) await allocate(other, actorId)
}

/** Every held order says why, and who has to act. */
export async function hold(id: string, reason: string, heldFor: 'seller' | 'warehouse', actorId?: string) {
  const { count } = await db.warehouseOrder.updateMany({ where: { orderId: id, order: { status: 'on_hold' } }, data: { holdReason: reason, heldFor } })
  if (count) return
  try {
    await move({
      id, to: 'on_hold', actorId, reason,
      save: async (tx, row) => {
        await release(tx, row)
        return { holdReason: reason, heldFor, pickListId: null }
      },
    })
  } catch (error) {
    return alreadyMoved(error)
  }
  const { sellerId, warehouseId, externalId } = await db.warehouseOrder.findUniqueOrThrow({ where: { orderId: id } })
  tellSeller(sellerId, id, `Order ${externalId} is on hold`, reason)
  if (heldFor === 'warehouse' && warehouseId) tellWarehouse(warehouseId, id, `Order ${externalId} is on hold`, reason)
}

export async function holdByHand(warehouseId: string, actorId: string, id: string, reason: string) {
  const row = await find({ warehouseId }, id)
  if (!['allocated', 'picking'].includes(row.order.status)) throw ApiError.conflict('Only an order that is reserved or being picked can be put on hold.', 'INVALID_TRANSITION')
  await hold(id, reason, 'warehouse', actorId)
  return get({ warehouseId }, id)
}
export async function tryAgain(scope: Scope, actorId: string, id: string) {
  await find(scope, id)
  await allocate(id, actorId)
  return get(scope, id)
}
/** Holds every order that was promised these batches and is not packed yet. They get other goods when they are tried again. */
export async function holdOrdersOf(batchIds: string[], reason: string, warehouseId?: string) {
  const promised = await db.warehouseAllocation.findMany({
    where: { batchId: { in: batchIds }, order: { ...(warehouseId ? { warehouseId } : {}), order: { status: { in: ['allocated', 'picking'] } } } },
  })
  const held = promised.filter(({ isOpen, picked, returned }) => isOpen || picked > returned)
  for (const orderId of new Set(held.map((one) => one.orderId))) await hold(orderId, reason, 'warehouse')
}
/** New goods came in: the oldest held orders are tried first. */
export async function retryHeld(sellerId: string) {
  for (const { orderId } of await db.warehouseOrder.findMany({ where: { sellerId, heldFor: 'seller', order: { status: 'on_hold' } }, orderBy: { createdAt: 'asc' }, take: 100 })) await allocate(orderId)
}
/** Orders that nothing was reserved for yet, for example because the server stopped during an import. */
export async function allocateWaiting() {
  for (const { orderId } of await db.warehouseOrder.findMany({ where: { order: { status: 'received' } }, orderBy: { createdAt: 'asc' }, take: 100 })) {
    // One order that fails must not stop the others.
    await allocate(orderId).catch((error: unknown) => logger.error({ orderId, error }, 'Warehousing: an order could not be reserved'))
  }
}

/* ---------- Changes ---------- */

export async function changeAddress(sellerId: string, id: string, { name, phone, address, city, state, pincode }: ShipTo) {
  await find({ sellerId }, id)
  const { count } = await db.warehouseOrder.updateMany({
    where: { orderId: id, order: { status: { in: ['received', 'on_hold', 'allocated', 'picking'] } } }, data: { shipName: name, shipPhone: phone, shipAddress: address, shipCity: city, shipState: state, shipPincode: pincode },
  })
  if (!count) throw ApiError.conflict('The address cannot change once the order is packed.', 'ALREADY_PACKED')
  return get({ sellerId }, id)
}

export async function cancel(scope: Scope, actorId: string, id: string, reason: string) {
  await find(scope, id)
  await move({
    id, to: 'cancelled', actorId, reason,
    save: async (tx, row) => {
      await release(tx, row)
      for (const dispatchId of new Set(row.parcels.flatMap((parcel) => parcel.dispatchId ?? []))) {
        // A hand-over that happens now is finished first, and then the parcel is gone.
        await tx.$queryRaw`SELECT id FROM warehouse_dispatches WHERE id = ${dispatchId}::uuid FOR UPDATE`
        if ((await tx.warehouseDispatch.findUniqueOrThrow({ where: { id: dispatchId } })).handedAt) throw ApiError.conflict('The carrier already has this parcel.', 'ALREADY_HANDED_OVER')
      }
      await tx.warehouseParcel.updateMany({ where: { orderId: id }, data: { dispatchId: null } })
      return { pickListId: null }
    },
  })
  const { warehouseId, externalId, order, allocations } = await find(scope, id)
  if (warehouseId && 'sellerId' in scope) tellWarehouse(warehouseId, id, `Order ${externalId} is cancelled`, order.status === 'cancelled' && out(allocations) ? 'Put the items back into their bins.' : reason)
  return get(scope, id)
}

/* ---------- Back into the bins ---------- */

/** One scan for each item of a cancelled order. It never left the building. */
export async function putBack(warehouseId: string, actorId: string, id: string, { scanId, allocationId, bin: code, quantity, state }: z.infer<typeof putBackSchema>) {
  const row = await find({ warehouseId }, id)
  const allocation = row.allocations.find((one) => one.id === allocationId)
  if (!allocation) throw ApiError.notFound('Item')
  const { product } = row.lines.find((line) => line.id === allocation.lineId)!
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    if (row.order.status === 'returning') throw ApiError.conflict('Give each returned item a grade and a photo.', 'NEEDS_GRADE')
    if (row.order.status !== 'cancelled') throw ApiError.conflict('This order is not cancelled.', 'NOT_RETURNING')
    await lockProducts(tx, [product.id])
    const now = await tx.warehouseAllocation.findUniqueOrThrow({ where: { id: allocationId } })
    const open = now.picked - now.returned
    if (quantity > open) throw ApiError.conflict(`Only ${open} are left to put back.`, 'TOO_MANY_PLACED')
    const bin = await binFor(tx, warehouseId, code, product, quantity)
    await post(tx, { warehouseId, productId: product.id, batchId: allocation.batchId, state, toBinId: bin.id, quantity, reason: 'put_back', orderId: id, actorId })
    await tx.warehouseAllocation.update({ where: { id: allocationId }, data: { returned: { increment: quantity } } })
  })
  return get({ warehouseId }, id)
}
/** Closes a return although something did not come back, with the reason for the seller's claim. */
export async function closeReturn(warehouseId: string, actorId: string, id: string, reason: string) {
  const { sellerId, externalId } = await find({ warehouseId }, id)
  await move({ id, to: 'return_closed', actorId, reason })
  tellSeller(sellerId, id, `The return of ${externalId} is closed`, reason)
  return get({ warehouseId }, id)
}
