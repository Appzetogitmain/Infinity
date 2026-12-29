import type { InvoiceDetailDto, InvoiceDto } from '@contracts/warehousing'
import { logger } from '@/config/logger'
import { db } from '@/config/database'
import { postEntry } from '@/core/payments/wallet'
import type { Prisma, WarehouseContract } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, dayOf, newCode, shortCode, startOf, tellSeller, today, type Tx } from './common'

/** What sellers pay for storage and work, once a month. Every number is the count of saved events, so it can be explained. */

type Scope = Partial<{ sellerId: string; warehouseId: string }>
const parts = { contract: { include: { warehouse: true, seller: true } } } as const satisfies Prisma.WarehouseInvoiceInclude
type Row = Prisma.WarehouseInvoiceGetPayload<{ include: typeof parts }>
const dto = ({ contract, contractId, firstDay, lastDay, paidAt, createdAt, ...row }: Row): InvoiceDto => ({
  id: row.id, code: row.code, contractId, warehouseName: contract.warehouse.name, sellerName: contract.seller.businessName, firstDay: dayOf(firstDay), lastDay: dayOf(lastDay),
  placeDays: row.placeDays, unitsReceived: row.unitsReceived, orders: row.orders, extraItems: row.extraItems, storagePaise: row.storagePaise, handlingPaise: row.handlingPaise, ordersPaise: row.ordersPaise,
  itemsPaise: row.itemsPaise, packedUnits: row.packedUnits, packingPaise: row.packingPaise, totalPaise: row.totalPaise, paidAt: paidAt?.toISOString() ?? null, createdAt: createdAt.toISOString(),
})

/** What happened under a contract from one day to another, both included. */
async function eventsOf(tx: Tx, contractId: string, first: string, last: string) {
  const during = { gte: startOf(first), lt: startOf(addDays(last, 1)) }
  const [days, arrivals, orders, packed] = await Promise.all([
    tx.warehouseUsage.findMany({ where: { contractId, day: { gte: dateOf(first), lte: dateOf(last) } }, orderBy: { day: 'asc' } }),
    tx.warehouseInbound.findMany({ where: { contractId } }),
    tx.warehouseOrder.findMany({ where: { contractId, order: { events: { some: { toStatus: 'dispatched', createdAt: during } } } }, include: { lines: true } }),
    tx.warehouseJobWork.findMany({ where: { made: { gt: 0 }, createdAt: during, job: { contractId } }, include: { job: true } }),
  ])
  const received = await tx.warehouseMovement.findMany({ where: { reason: 'received', orderId: { in: arrivals.map(({ orderId }) => orderId) }, createdAt: during } })
  return { days, received, orders, packed }
}

/** Writes the invoice of one period. A period without any cost is saved as paid, so the next one starts after it. */
export async function bill(tx: Tx, contract: WarehouseContract, first: string, last: string) {
  const { days, received, orders, packed } = await eventsOf(tx, contract.orderId, first, last)
  const items = orders.map(({ lines }) => lines.reduce((sum, { quantity }) => sum + quantity, 0))
  const placeDays = days.reduce((sum, { units }) => sum + units, 0)
  const unitsReceived = received.reduce((sum, { quantity }) => sum + quantity, 0)
  const extraItems = items.reduce((sum, count) => sum + count - 1, 0)
  const cost = {
    storagePaise: placeDays * contract.storagePaise, handlingPaise: unitsReceived * contract.handlingPaise, ordersPaise: orders.length * contract.orderPaise, itemsPaise: extraItems * contract.itemPaise,
    packingPaise: packed.reduce((sum, { made, job }) => sum + made * job.pricePaise, 0),
  }
  const totalPaise = Object.values(cost).reduce((sum, one) => sum + one, 0)
  await tx.warehouseInvoice.create({
    data: {
      contractId: contract.orderId, code: newCode('INV'), firstDay: dateOf(first), lastDay: dateOf(last), placeDays, unitsReceived, orders: orders.length, extraItems, packedUnits: packed.reduce((sum, { made }) => sum + made, 0), ...cost, totalPaise, paidAt: totalPaise ? null : new Date(),
    },
  })
  return totalPaise
}

const monthEnd = (day: string) => {
  const [year = 0, month = 0] = day.split('-').map(Number)
  return dayOf(new Date(Date.UTC(year, month, 0)))
}
/** The first day that is on no invoice yet. */
export async function nextDay(tx: Tx, contract: WarehouseContract) {
  const last = await tx.warehouseInvoice.findFirst({ where: { contractId: contract.orderId }, orderBy: { lastDay: 'desc' } })
  return last ? addDays(dayOf(last.lastDay), 1) : today(contract.createdAt)
}

export const lockContract = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`

/** Once a month is over, its invoice is written. After a pause it writes every month that is missing. */
export async function issue() {
  const running = await db.warehouseContract.findMany({ where: { order: { status: { in: ['active', 'suspended', 'notice_given'] } } } })
  for (const { orderId, sellerId } of running) {
    const work = db.$transaction(async (tx) => {
      await lockContract(tx, orderId)
      const contract = await tx.warehouseContract.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
      if (contract.order.status === 'ended') return 0
      let sum = 0
      for (let first = await nextDay(tx, contract); monthEnd(first) < today(); first = addDays(monthEnd(first), 1)) sum += await bill(tx, contract, first, monthEnd(first))
      return sum
    })
    // One that fails does not stop the others. The next sweep tries it again.
    const total = await work.catch((error: unknown) => {
      logger.error({ error: (error as Error).message, contractId: orderId }, 'Warehousing: an invoice was not written')
      return 0
    })
    if (total) tellSeller(sellerId, orderId, 'Your storage invoice is ready', `₹${(total / 100).toLocaleString('en-IN')} for storage and orders. Please pay it in Warehousing.`)
  }
}

export const unpaid = (tx: Tx, contractId: string) => tx.warehouseInvoice.findMany({ where: { contractId, paidAt: null }, orderBy: { firstDay: 'asc' } })

/** Marks invoices as paid, and gives the money to the partner who runs the warehouse. What a warehouse of Infinity earns stays with Infinity. */
export async function settle(tx: Tx, invoices: { id: string; code: string; totalPaise: number }[], ownerId: string | null) {
  for (const { id, code, totalPaise } of invoices) {
    await tx.warehouseInvoice.update({ where: { id }, data: { paidAt: new Date() } })
    if (ownerId) await postEntry(tx, { accountId: ownerId, amountPaise: totalPaise, kind: 'warehousing.invoice', reference: `warehousing.invoice:${id}`, note: code })
  }
}

/** The oldest invoices that make up exactly this amount. A new one can be written while somebody pays. */
export function paidWith<T extends { totalPaise: number }>(invoices: readonly T[], amountPaise: number): T[] | undefined {
  let sum = 0
  for (const [index, { totalPaise }] of invoices.entries()) {
    sum += totalPaise
    if (sum === amountPaise) return invoices.slice(0, index + 1)
  }
  return undefined
}

export const list = async (scope: Scope) =>
  (await db.warehouseInvoice.findMany({ where: { totalPaise: { gt: 0 }, contract: scope }, include: parts, orderBy: { createdAt: 'desc' }, take: 500 })).map(dto)

export async function get(scope: Scope, id: string): Promise<InvoiceDetailDto> {
  const row = await db.warehouseInvoice.findFirst({ where: { id, contract: scope }, include: parts })
  if (!row) throw ApiError.notFound('Invoice')
  const { days, received, orders, packed } = await eventsOf(db, row.contractId, dayOf(row.firstDay), dayOf(row.lastDay))
  const arrivals = new Map<string, number>()
  for (const { orderId, quantity } of received) arrivals.set(orderId!, (arrivals.get(orderId!) ?? 0) + quantity)
  const jobs = new Map<string, { code: string; units: number; paise: number }>()
  for (const { made, job } of packed) jobs.set(job.id, { code: job.code, units: (jobs.get(job.id)?.units ?? 0) + made, paise: (jobs.get(job.id)?.paise ?? 0) + made * job.pricePaise })
  return {
    ...dto(row), packed: [...jobs.values()], days: days.map(({ day, units }) => ({ day: dayOf(day), units })), arrivals: [...arrivals].map(([id, units]) => ({ code: shortCode('IN', id), units })),
    sent: orders.map(({ externalId, lines }) => ({ externalId, items: lines.reduce((sum, { quantity }) => sum + quantity, 0) })),
  }
}
