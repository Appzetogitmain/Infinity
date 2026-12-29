import { QUOTE_DAYS, type ContractDto, type ContractState, type EndContract, type EnquiryInput, type QuoteInput } from '@contracts/warehousing'
import { logger } from '@/config/logger'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Prisma, WarehouseContract, WarehouseSeller } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, alreadyMoved, dateOf, dayOf, history, module, tellSeller, tellWarehouse, today, type Tx } from './common'
import { unitsTaken } from './rules'
import { lockZone, reservedIn } from './warehouses.service'
import { contractFlow as flow } from './warehousing.flow'

/** Renting space: enquiry, quote, deposit, use and end. The deposit stays with Infinity until the contract ends. */

export type Scope = { sellerId: string } | { warehouseId: string }
const parts = { order: { include: { events: true } }, warehouse: true, zone: true, seller: true } as const satisfies Prisma.WarehouseContractInclude
type Row = Prisma.WarehouseContractGetPayload<{ include: typeof parts }>

/** What has to be paid before the contract starts. */
const dueOf = ({ order, acceptedAt, depositPaise, paidPaise }: Row) => (order.status === 'quoted' && acceptedAt ? depositPaise - paidPaise : 0)

const dto = (row: Row): ContractDto => ({
  id: row.orderId, status: row.order.status as ContractState, warehouse: { id: row.warehouseId, name: row.warehouse.name, city: row.warehouse.city, phone: row.warehouse.phone }, zoneName: row.zone.name,
  seller: { id: row.sellerId, businessName: row.seller.businessName, contactName: row.seller.contactName, phone: row.seller.phone },
  goodsType: row.goodsType as ContractDto['goodsType'], goods: row.goods, units: row.units, startDay: dayOf(row.startDay), endDay: row.endDay && dayOf(row.endDay),
  storagePaise: row.storagePaise, handlingPaise: row.handlingPaise, orderPaise: row.orderPaise, itemPaise: row.itemPaise, depositPaise: row.depositPaise, paidPaise: row.paidPaise, noticeDays: row.noticeDays, terms: row.terms,
  quoteUntil: row.quoteUntil?.toISOString() ?? null, isAccepted: row.acceptedAt !== null, duePaise: dueOf(row), noticeEndsOn: row.noticeEndsOn && dayOf(row.noticeEndsOn), duesPaise: row.duesPaise, duesNote: row.duesNote,
  returnedPaise: row.returnedPaise, createdAt: row.createdAt.toISOString(), history: history(row.order.events),
})

async function find(scope: Partial<{ sellerId: string; warehouseId: string }>, id: string) {
  const row = await db.warehouseContract.findFirst({ where: { orderId: id, ...scope }, include: parts })
  if (!row) throw ApiError.notFound('Contract')
  return row
}
export const list = async (scope: Partial<{ sellerId: string; warehouseId: string }>) => (await db.warehouseContract.findMany({ where: scope, include: parts, orderBy: { createdAt: 'desc' }, take: 500 })).map(dto)
export async function get(scope: Scope, id: string) {
  await settlePaid(id)
  return dto(await find(scope, id))
}

type Move = { id: string; to: ContractState; actorId?: string; reason?: string; save?: (tx: Tx, row: WarehouseContract) => Promise<Prisma.WarehouseContractUpdateInput | void> }
/** Changes the status. `save` sees the contract as it is at that moment, throws to refuse, and returns what else changes. */
const move = ({ id, to, actorId, reason, save }: Move) =>
  changeOrderStatus({
    module, flow, id, to, actorId, reason,
    alsoSave: async (tx) => {
      const data = await save?.(tx, await tx.warehouseContract.findUniqueOrThrow({ where: { orderId: id } }))
      if (data) await tx.warehouseContract.update({ where: { orderId: id }, data })
    },
  })

const noDanger = 'We cannot store dangerous goods.'
/** The seller asks for space. Nothing is kept for them yet. */
export async function enquire(seller: WarehouseSeller, { zoneId, startDay, endDay, ...input }: EnquiryInput, key: string) {
  const zone = await db.warehouseZone.findFirst({ where: { id: zoneId, isActive: true }, include: { warehouse: true } })
  if (!zone || !zone.warehouse.isActive || zone.warehouse.approvalStatus !== 'approved') throw ApiError.notFound('Space')
  if (!zone.goods.includes(input.goodsType)) throw ApiError.validation({ goodsType: input.goodsType === 'dangerous' ? noDanger : 'This zone does not accept these goods.' })
  if (startDay < today()) throw ApiError.validation({ startDay: 'Choose today or later.' })
  const { id } = await createOrder({
    module, flow, customerId: seller.accountId, totalPaise: 0, idempotencyKey: key,
    alsoSave: async (tx, order) => {
      // The rate of the zone is where the quote starts.
      await tx.warehouseContract.create({ data: { ...input, orderId: order.id, warehouseId: zone.warehouseId, zoneId, sellerId: seller.id, storagePaise: zone.ratePaise, startDay: dateOf(startDay), endDay: endDay ? dateOf(endDay) : null } })
    },
  })
  tellWarehouse(zone.warehouseId, id, 'New enquiry', `${input.units} pallet places from ${startDay}.`)
  return get({ sellerId: seller.id }, id)
}

const makeRoom = async (tx: Tx, { orderId, zoneId, units, startDay, endDay }: WarehouseContract) => {
  await lockZone(tx, zoneId)
  const zone = await tx.warehouseZone.findUniqueOrThrow({ where: { id: zoneId } })
  const from = dayOf(startDay)
  const free = zone.units - unitsTaken(await reservedIn(tx, [zoneId], orderId), from > today() ? from : today(), endDay && dayOf(endDay))
  if (free < units) throw ApiError.conflict(`Only ${Math.max(0, free)} pallet places are free in this period.`, 'NO_SPACE')
  return zone
}

/** The rate and the terms. From now the space is kept for the seller until the quote ends. */
export async function quote(warehouseId: string, actorId: string, id: string, input: QuoteInput) {
  const { sellerId } = await find({ warehouseId }, id)
  await move({
    id, to: 'quoted', actorId,
    save: async (tx, row) => {
      const zone = await makeRoom(tx, row)
      if (!zone.goods.includes(row.goodsType)) throw ApiError.conflict('This zone does not accept these goods.', 'WRONG_GOODS')
      await tx.order.update({ where: { id }, data: { totalPaise: input.depositPaise } })
      return { ...input, quoteUntil: new Date(Date.now() + QUOTE_DAYS * 86_400_000) }
    },
  })
  await recordAudit(actorId, 'warehousing.contract.quote', 'order', id, { depositPaise: input.depositPaise, storagePaise: input.storagePaise })
  tellSeller(sellerId, id, 'Your storage quote is ready', `Answer within ${QUOTE_DAYS} days. The space is kept for you until then.`)
  return get({ warehouseId }, id)
}

/** Agreeing to the terms. Without a deposit the contract starts at once, otherwise when it is paid. */
export async function accept(sellerId: string, actorId: string, id: string, expectedDepositPaise: number) {
  const row = await find({ sellerId }, id)
  if (row.order.status !== 'quoted' || !row.quoteUntil || row.quoteUntil <= new Date()) throw ApiError.conflict('This quote has ended. Ask for a new one.', 'QUOTE_ENDED')
  if (row.depositPaise !== expectedDepositPaise) throw ApiError.conflict('The deposit has changed. Please read the quote again.', 'PRICE_CHANGED')
  await db.warehouseContract.updateMany({ where: { orderId: id, acceptedAt: null }, data: { acceptedAt: new Date() } })
  await recordAudit(actorId, 'warehousing.contract.accept', 'order', id, { depositPaise: row.depositPaise })
  return get({ sellerId }, id)
}

export async function decline(scope: Scope, actorId: string, id: string, reason: string) {
  const row = await find(scope, id)
  await move({
    id, to: 'declined', actorId, reason,
    save: async (_tx, { paidPaise }) => {
      if (paidPaise) throw ApiError.conflict('The deposit was just paid.', 'JUST_PAID')
    },
  })
  if ('warehouseId' in scope) tellSeller(row.sellerId, id, 'No agreement on storage', reason)
  else tellWarehouse(row.warehouseId, id, 'A quote was declined', reason)
  return get(scope, id)
}

/* ---------- The deposit, through core payments ---------- */

export async function depositDue(tx: Tx, id: string) {
  const row = await tx.warehouseContract.findUniqueOrThrow({ where: { orderId: id }, include: parts })
  const due = dueOf(row)
  if (!due || !row.quoteUntil || row.quoteUntil <= new Date()) throw ApiError.conflict('There is nothing to pay for this contract now.', 'NOT_PAYABLE')
  return due
}

/** False sends the money to the seller's balance: it came twice, too late, or the space is gone. */
export async function onDepositPaid(tx: Tx, id: string, amountPaise: number) {
  // A decline that happens now waits here, and then sees the money.
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`
  const row = await tx.warehouseContract.findUniqueOrThrow({ where: { orderId: id }, include: parts })
  if (dueOf(row) !== amountPaise) return false
  if (!row.quoteUntil || row.quoteUntil <= new Date()) {
    try {
      await makeRoom(tx, row)
    } catch (error) {
      if (error instanceof ApiError) return false
      throw error
    }
  }
  await tx.warehouseContract.update({ where: { orderId: id }, data: { paidPaise: amountPaise } })
  setTimeout(() => void settlePaid(id).catch((error: unknown) => logger.error({ error }, 'A paid storage contract waits for the worker')), 500)
  return true
}

/** The payment and the status are saved one after the other: reading the contract, or the sweep, does the second part. */
export async function settlePaid(id: string) {
  const row = await db.warehouseContract.findUnique({ where: { orderId: id }, include: parts })
  if (!row || row.order.status !== 'quoted' || !row.acceptedAt || dueOf(row)) return
  // Without a deposit nothing was paid, so the quote itself must still stand.
  if (!row.paidPaise && (!row.quoteUntil || row.quoteUntil <= new Date())) return
  await move({ id, to: 'active' }).then(() => tellWarehouse(row.warehouseId, id, 'A storage contract started', `${row.seller.businessName}, ${row.units} pallet places.`)).catch(alreadyMoved)
}

/* ---------- While it runs, and its end ---------- */

export async function suspend(warehouseId: string, actorId: string, id: string, reason: string) {
  const { sellerId } = await find({ warehouseId }, id)
  await move({ id, to: 'suspended', actorId, reason })
  await recordAudit(actorId, 'warehousing.contract.suspend', 'order', id, { reason })
  tellSeller(sellerId, id, 'Your storage contract is suspended', reason)
  return get({ warehouseId }, id)
}
export async function resume(warehouseId: string, actorId: string, id: string) {
  await find({ warehouseId }, id)
  await move({ id, to: 'active', actorId })
  return get({ warehouseId }, id)
}
export async function giveNotice(scope: Scope, actorId: string, id: string, reason: string) {
  const row = await find(scope, id)
  await move({ id, to: 'notice_given', actorId, reason, save: async (_tx, { noticeDays }) => ({ noticeEndsOn: dateOf(addDays(today(), noticeDays)) }) })
  if ('warehouseId' in scope) tellSeller(row.sellerId, id, 'The warehouse ends your contract', reason)
  else tellWarehouse(row.warehouseId, id, 'A seller ends the contract', reason)
  return get(scope, id)
}

/** The goods are gone, what is owed is kept from the deposit, and the rest goes to the seller's balance. */
export async function end(warehouseId: string, actorId: string, id: string, { duesPaise, note }: EndContract) {
  const { warehouse, seller } = await find({ warehouseId }, id)
  await move({
    id, to: 'ended', actorId, reason: note || undefined,
    save: async (tx, { sellerId, paidPaise }) => {
      if (duesPaise > paidPaise) throw ApiError.validation({ duesPaise: 'This is more than the deposit.' })
      // With a second contract in the same building the goods may belong to that one.
      const others = await tx.warehouseContract.count({ where: { sellerId, warehouseId, orderId: { not: id }, order: { status: { in: ['active', 'suspended', 'notice_given'] } } } })
      if (!others && (await tx.warehouseStock.count({ where: { warehouseId, quantity: { gt: 0 }, product: { sellerId } } }))) throw ApiError.conflict('Goods of this seller are still in the bins.', 'GOODS_REMAIN')
      if (await tx.warehouseInbound.count({ where: { contractId: id, order: { status: { in: ['planned', 'arrived', 'checking', 'difference_found', 'put_away'] } } } })) throw ApiError.conflict('An arrival of this contract is still open.', 'ARRIVAL_OPEN')
      const returnedPaise = paidPaise - duesPaise
      await postEntry(tx, { accountId: seller.accountId, amountPaise: returnedPaise, kind: 'refund', reference: `warehousing.deposit:${id}`, note: 'Storage deposit' })
      // What a warehouse of Infinity keeps stays with Infinity.
      if (warehouse.ownerId) await postEntry(tx, { accountId: warehouse.ownerId, amountPaise: duesPaise, kind: 'warehousing.dues', reference: `warehousing.dues:${id}`, note: note.slice(0, 200) })
      return { duesPaise, duesNote: note, returnedPaise, endDay: dateOf(today()) }
    },
  })
  await recordAudit(actorId, 'warehousing.contract.end', 'order', id, { duesPaise, note })
  tellSeller(seller.id, id, 'Your storage contract has ended', 'What is left of the deposit is in your Infinity balance.')
  return get({ warehouseId }, id)
}

/* ---------- What a contract used ---------- */

export async function usage(scope: Scope, id: string) {
  await find(scope, id)
  return (await db.warehouseUsage.findMany({ where: { contractId: id }, orderBy: { day: 'desc' }, take: 366 })).map(({ day, units, binsUsed, items }) => ({ day: dayOf(day), units, binsUsed, items }))
}

/** Writes down today's use once for each running contract. Reserved space counts even when it is empty. */
export async function measure() {
  const day = dateOf(today())
  const rows = await db.warehouseContract.findMany({ where: { startDay: { lte: day }, order: { status: { in: ['active', 'suspended', 'notice_given'] } } } })
  const done = new Set((await db.warehouseUsage.findMany({ where: { day } })).map(({ contractId }) => contractId))
  for (const { orderId, sellerId, warehouseId, units } of rows.filter(({ orderId }) => !done.has(orderId))) {
    const stock = await db.warehouseStock.findMany({ where: { warehouseId, quantity: { gt: 0 }, product: { sellerId } } })
    await db.warehouseUsage.createMany({
      data: [{ contractId: orderId, day, units, binsUsed: new Set(stock.map(({ binId }) => binId)).size, items: stock.reduce((sum, { quantity }) => sum + quantity, 0) }], skipDuplicates: true,
    })
  }
}

/** Starts what was paid, and ends quotes that nobody answered. */
export async function keepTimeLimits() {
  const quoted = { status: 'quoted' }
  for (const { orderId } of await db.warehouseContract.findMany({ where: { acceptedAt: { not: null }, order: quoted }, take: 200 })) await settlePaid(orderId)
  for (const { orderId } of await db.warehouseContract.findMany({ where: { quoteUntil: { lte: new Date() }, paidPaise: 0, order: quoted }, take: 200 })) {
    await move({
      id: orderId, to: 'declined', reason: 'The quote was not accepted in time.',
      save: async (_tx, { paidPaise }) => {
        if (paidPaise) throw ApiError.conflict('It was just paid.', 'ORDER_CHANGED')
      },
    }).catch(alreadyMoved)
  }
}
