import type { AdminList, AdminOrder, AdminReview, AdminSubscription, AdminTask, FreeDriver, Range, Summary } from '@contracts/laundry/admin'
import type { ServiceId } from '@contracts/laundry'
import type { Address } from '@contracts/addresses'
import { isOver, laundryStates, type LaundryState } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { addDays, dateOf, startOfDate } from '@/core/booking/hours'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus } from '@/core/orders/orders.service'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { handOver, wasDone } from './custody'
import { calls } from './dispatch.service'
import { laundryFlow } from './laundry.flow'
import { settledOf, shopMoney } from './money.service'
import { HOUR } from './rules'
import { dayText } from './shops.service'
import { cardDto, dueOf, findOrder, lock, MODULE, orderDto, peopleOf, personOf, refuse, ridersOf, small, totalOf } from './store'
import { askCaptains, closeCaptains, FRESH_LOCATION, tellCustomer, tellShop } from './tell'

/** What our team sees and does. Everything that changes something is in the audit log. */

const open = laundryStates.filter((state) => !isOver(state))
const working = open.filter((state) => state !== 'delivered')
const never = ['pending', 'cancelled', 'declined', 'expired', 'returned', 'return_requested', 'returning']
const lateBefore = () => new Date(Date.now() - 2 * HOUR)

export async function summary({ from, to, city }: Range): Promise<Summary> {
  const span = { gte: new Date(startOfDate(from)), lt: new Date(startOfDate(addDays(to, 1))) }
  const shop: Prisma.LaundryShopWhereInput = city ? { city: { equals: city, mode: 'insensitive' } } : {}
  const today = startOfDate(dateOf(Date.now()))
  const count = (where: Prisma.LaundryOrderWhereInput) => db.laundryOrder.count({ where: { shop, ...where } })
  const at = (...status: LaundryState[]) => count({ order: { status: { in: status } } })
  const [shops, waitingShops, waitingServices, ordersToday, pickups, processing, ready, out, late, awaiting, subscribers, openClaims, withoutRider, rewashes, cancelled, rows, money] = await Promise.all([
    db.laundryShop.count({ where: { ...shop, isActive: true } }), db.laundryShop.count({ where: { ...shop, approvalStatus: 'pending' } }), db.laundryShop.count({ where: { ...shop, approvalStatus: 'approved', services: { some: { isOn: true, approvalStatus: 'pending' } } } }),
    count({ createdAt: { gte: new Date(today) } }), at('accepted', 'collected'), at('processing', 'quality_check'), at('ready', 'return_requested'), at('out_for_delivery', 'returning'), count({ order: { status: { in: working } }, dueAt: { lt: lateBefore() } }),
    at('awaiting_approval'), db.laundrySubscription.count({ where: { shop, order: { status: 'active' } } }), db.laundryClaim.count({ where: { status: { in: ['open', 'checking'] }, order: { shop } } }),
    db.laundryTask.count({ where: { by: 'infinity', status: 'open', windowAt: { lt: new Date() }, order: { shop } } }), count({ rewashOfId: { not: null }, createdAt: span }), count({ createdAt: span, order: { status: { in: ['cancelled', 'declined', 'expired', 'returned'] } } }),
    db.laundryOrder.findMany({
      where: { shop, createdAt: span, order: { status: { notIn: never } } }, take: 20_000,
      include: { shop: { select: { id: true, name: true } }, items: { select: { service: true, linePaise: true, unit: true, accepted: true, declared: true } }, couponUse: { select: { isOurs: true } }, tasks: { where: { status: 'done' }, select: { payPaise: true } } },
    }),
    shopMoney(),
  ])
  const byDay = new Map<string, { orders: number; grossPaise: number }>()
  const byService = new Map<ServiceId, { orders: number; paise: number }>()
  const byShop = new Map<string, { id: string; name: string; orders: number; grossPaise: number; late: number }>()
  let grossPaise = 0
  let platformPaise = 0
  let grams = 0
  for (const row of rows) {
    const total = totalOf(row)
    grossPaise += total
    platformPaise += settledOf(row).platformPaise
    const day = byDay.get(dateOf(row.createdAt)) ?? { orders: 0, grossPaise: 0 }
    byDay.set(dateOf(row.createdAt), { orders: day.orders + 1, grossPaise: day.grossPaise + total })
    const one = byShop.get(row.shopId) ?? { ...row.shop, orders: 0, grossPaise: 0, late: 0 }
    byShop.set(row.shopId, { ...one, orders: one.orders + 1, grossPaise: one.grossPaise + total, late: one.late + (row.dueAt > row.firstDueAt ? 1 : 0) })
    for (const { unit, accepted, declared } of row.items) if (unit === 'kg') grams += accepted ?? declared
    for (const service of new Set(row.items.map((item) => item.service as ServiceId))) {
      const before = byService.get(service) ?? { orders: 0, paise: 0 }
      byService.set(service, { orders: before.orders + 1, paise: before.paise + row.items.filter((item) => item.service === service).reduce((sum, { linePaise }) => sum + linePaise, 0) })
    }
  }
  return {
    shops, waitingShops, waitingServices, ordersToday, pickups, processing, ready, out, late, awaiting, subscribers, openClaims, withoutRider, grams, grossPaise, platformPaise, duePaise: money.reduce((sum, { duePaise }) => sum + Math.max(0, duePaise), 0),
    averagePaise: rows.length ? Math.round(grossPaise / rows.length) : 0, rewashes, cancelled, days: [...byDay].map(([day, sum]) => ({ day, ...sum })).sort((a, b) => a.day.localeCompare(b.day)),
    services: [...byService].map(([service, sum]) => ({ service, ...sum })).sort((a, b) => b.paise - a.paise), topShops: [...byShop.values()].sort((a, b) => b.grossPaise - a.grossPaise).slice(0, 20),
  }
}

const PAGE = 50
const groups: Record<AdminList['group'], Prisma.LaundryOrderWhereInput> = {
  all: {}, open: { order: { status: { in: open } } }, awaiting: { order: { status: 'awaiting_approval' } }, late: { order: { status: { in: working } } }, visits: { kind: 'visit' }, counter: { origin: 'counter' }, done: { order: { status: 'completed' } },
  cancelled: { order: { status: { in: ['cancelled', 'declined', 'expired', 'returned'] } } },
}
export async function orders({ group, search, shopId, page }: AdminList) {
  const word = search.trim()
  const found = word ? await db.account.findMany({ where: { role: 'customer', OR: [{ phone: { contains: word } }, { name: { contains: word, mode: 'insensitive' } }] }, select: { id: true }, take: 500 }) : []
  const where: Prisma.LaundryOrderWhereInput = {
    AND: [
      groups[group], group === 'late' ? { dueAt: { lt: lateBefore() } } : {}, shopId ? { shopId } : {},
      word ? { OR: [{ number: { contains: word.toUpperCase() } }, { guestPhone: { contains: word } }, { shop: { name: { contains: word, mode: 'insensitive' } } }, { order: { customerId: { in: found.map(({ id }) => id) } } }] } : {},
    ],
  }
  const [total, rows] = await Promise.all([db.laundryOrder.count({ where }), db.laundryOrder.findMany({ where, include: small, orderBy: group === 'late' ? { dueAt: 'asc' } : { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE })])
  const people = await peopleOf(rows.map(({ order }) => order.customerId))
  return { total, rows: rows.map((row) => ({ ...cardDto(row), customer: personOf(row, people) })) }
}

export async function order(staffId: string, id: string): Promise<AdminOrder> {
  const row = await findOrder({}, id)
  const [dto, people, handovers, money] = await Promise.all([
    orderDto(row, false), peopleOf([row.order.customerId]), db.laundryHandover.findMany({ where: { orderId: id }, orderBy: { createdAt: 'asc' } }),
    db.laundryOrder.findUniqueOrThrow({ where: { orderId: id }, include: { couponUse: { select: { isOurs: true } }, tasks: { where: { status: 'done' }, select: { payPaise: true } } } }),
    // Addresses, photos and phone numbers are private, so every look is recorded.
    recordAudit(staffId, 'laundry.order.view', 'laundry_order', id),
  ])
  return {
    ...dto, customer: personOf(row, people), settled: settledOf(money),
    handovers: handovers.map((one) => ({ from: one.fromHolder, to: one.toHolder, bagCodes: one.bagCodes, proof: one.proof, note: one.note, at: one.createdAt.toISOString() })),
  }
}

/* ---------- Journeys ---------- */

const taskParts = { order: { include: { shop: true, order: { select: { status: true } } } } } as const satisfies Prisma.LaundryTaskInclude
export async function tasks(): Promise<AdminTask[]> {
  const rows = await db.laundryTask.findMany({ where: { status: { in: ['open', 'assigned', 'arrived', 'carrying'] } }, include: taskParts, orderBy: { windowAt: 'asc' }, take: 500 })
  const riderOf = await ridersOf(rows)
  return rows.map((task) => ({
    id: task.id, leg: task.leg as 'pickup', attempt: task.attempt, by: task.by as 'own', status: task.status as 'open', windowAt: task.windowAt.toISOString(), bagCodes: task.bagCodes, failReason: task.failReason, rider: riderOf(task),
    doneAt: null, orderId: task.orderId, number: task.order.number, shopName: task.order.shop.name, city: task.order.shop.city, isUnprocessed: ['return_requested', 'returning'].includes(task.order.order.status),
    cashPaise: task.leg === 'return' && task.order.payBy === 'cash' ? dueOf(task.order) : 0, payPaise: task.payPaise,
  }))
}

export async function freeDrivers(taskId: string): Promise<FreeDriver[]> {
  const task = await db.laundryTask.findUnique({ where: { id: taskId }, include: taskParts })
  if (!task) throw ApiError.notFound('Journey')
  const place = task.leg === 'pickup' && task.order.pickupAddress ? (task.order.pickupAddress as Address).location : task.order.shop
  const drivers = await db.driver.findMany({ where: { status: 'approved', isOnline: true, services: { has: MODULE }, account: { isActive: true }, locatedAt: { gte: new Date(Date.now() - FRESH_LOCATION) } }, include: { account: true }, take: 500 })
  const busy = await db.laundryTask.groupBy({ by: ['driverId'], where: { driverId: { in: drivers.map(({ accountId }) => accountId) }, status: { in: ['assigned', 'arrived', 'carrying'] } }, _count: true })
  return drivers
    .filter(({ latitude, longitude }) => latitude !== null && longitude !== null)
    .map((driver) => ({
      id: driver.accountId, name: driver.account.name, phone: driver.account.phone, vehicle: [driver.vehicleType, driver.vehicleNumber].filter(Boolean).join(' '), journeys: busy.find(({ driverId }) => driverId === driver.accountId)?._count ?? 0,
      distanceKm: Math.round(metersBetween(place, { latitude: driver.latitude!, longitude: driver.longitude! }) / 100) / 10,
    }))
    .sort((a, b) => a.journeys - b.journeys || a.distanceKm - b.distanceKm).slice(0, 50)
}

/** Before the bags are taken only. A rider who carries bags hands them over first, bag by bag. */
export async function assignTask(staffId: string, taskId: string, driverId: string, note: string) {
  const driver = await db.driver.findFirst({ where: { accountId: driverId, status: 'approved' } })
  if (!driver) throw ApiError.notFound('Captain')
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`laundry_driver|${driverId}`}))`
    if (await tx.laundryTask.count({ where: { driverId, status: { in: ['assigned', 'arrived', 'carrying'] }, id: { not: taskId } } })) throw refuse('This captain has another laundry journey now.', 'HAS_ORDER')
    const { count } = await tx.laundryTask.updateMany({ where: { id: taskId, by: 'infinity', status: { in: ['open', 'assigned', 'arrived'] } }, data: { driverId, status: 'assigned', assignedAt: new Date(), arrivedAt: null } })
    if (!count) throw refuse('The rider carries the bags already. Confirm a handover first.', 'HOLDS_BAGS')
  })
  closeCaptains(taskId, driverId)
  await recordAudit(staffId, 'laundry.task.assign', 'laundry_task', taskId, { driverId, note })
  return tasks()
}
export async function askAgain(staffId: string, taskId: string) {
  const task = await db.laundryTask.findUnique({ where: { id: taskId } })
  if (task?.status !== 'open') throw refuse('This journey has a rider already.')
  calls.resend(taskId, new Date(Math.min(task.windowAt.getTime(), Date.now() - 60_000)))
  askCaptains(taskId)
  await recordAudit(staffId, 'laundry.task.ask', 'laundry_task', taskId)
  return tasks()
}

/**
 * Both sides told our team who has the bags, because the apps could not do it. The audit log keeps who confirmed it.
 * Where that ends a journey or the order, the state follows, so nothing stays open.
 */
export async function supportHandover(staffId: string, id: string, input: { to: 'customer' | 'rider' | 'shop'; bagCodes: string[]; note: string; operation: string }) {
  if (await wasDone(input.operation)) return order(staffId, id)
  const row = await findOrder({}, id)
  const bags = row.bagList.filter(({ code }) => input.bagCodes.includes(code))
  const from = bags[0]?.holder as 'customer' | 'rider' | 'shop' | undefined
  if (!from || bags.some(({ holder }) => holder !== from)) throw refuse('Choose bags that are with the same person.')
  if (from === input.to) throw refuse('These bags are there already.')
  const status = row.order.status as LaundryState
  const task = row.tasks.findLast(({ status: at }) => at === 'carrying')
  const isAll = row.bagList.filter(({ holder }) => holder === from).every(({ code }) => input.bagCodes.includes(code))
  const next = !isAll ? undefined
    : input.to === 'shop' ? ({ collected: 'received', out_for_delivery: 'ready', returning: 'return_requested' } as Partial<Record<LaundryState, LaundryState>>)[status]
      : input.to === 'customer' ? ({ out_for_delivery: 'delivered', ready: 'delivered', return_requested: 'returned', returning: 'returned' } as Partial<Record<LaundryState, LaundryState>>)[status] : undefined
  if (input.to === 'customer' && next === undefined) throw refuse('These bags cannot go to the customer in this state. Ask for a return first.')
  if (next === 'delivered' && (dueOf(row) > 0 || row.items.some(({ isAccepted, stage }) => isAccepted && stage !== 'packed'))) throw refuse('This order is not paid or not packed yet.')
  const save = async (tx: Prisma.TransactionClient) => {
    await lock(tx, id)
    await handOver(tx, { orderId: id, taskId: task?.id ?? null, from, to: input.to, toId: input.to === 'rider' ? (task?.driverId ?? task?.staffId ?? null) : null, bagCodes: input.bagCodes, proof: 'support', note: input.note, operation: input.operation })
    if (isAll && task && input.to !== 'rider') await tx.laundryTask.update({ where: { id: task.id }, data: { status: task.leg === 'pickup' ? (input.to === 'shop' ? 'done' : 'failed') : input.to === 'customer' ? 'done' : 'failed', doneAt: new Date() } })
  }
  if (next) await changeOrderStatus({ module: MODULE, flow: laundryFlow, id, to: next, actorId: staffId, reason: `Confirmed by support: ${input.note}`, alsoSave: save })
  else await db.$transaction(save)
  await recordAudit(staffId, 'laundry.handover', 'laundry_order', id, input)
  tellCustomer(id, 'Your bags', 'Our team confirmed a handover of your bags. See your order.')
  tellShop(row.shopId, id, 'Handover confirmed', `Order ${row.number}`)
  return order(staffId, id)
}

/* ---------- Plans and reviews ---------- */

export async function subscriptions(): Promise<AdminSubscription[]> {
  const rows = await db.laundrySubscription.findMany({ where: { isPaid: true }, include: { order: true, shop: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 1000 })
  const people = await peopleOf(rows.map(({ customerId }) => customerId))
  return rows.map((row) => ({
    id: row.orderId, customer: { name: people.get(row.customerId)?.name || 'Customer', phone: people.get(row.customerId)?.phone ?? '' }, shopName: row.shop.name, name: row.name, status: row.order.status as 'active', totalPaise: Number(row.order.totalPaise),
    startDay: dayText(row.startDay), endDay: dayText(row.endDay),
  }))
}
export async function reviews(): Promise<AdminReview[]> {
  const rows = await db.laundryReview.findMany({ include: { shop: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 500 })
  const people = await peopleOf(rows.map(({ customerId }) => customerId))
  return rows.map((row) => ({ id: row.orderId, shopName: row.shop.name, name: people.get(row.customerId)?.name ?? '', stars: row.stars, text: row.text, reply: row.reply, isHidden: row.isHidden, createdAt: row.createdAt.toISOString() }))
}
/** A hidden review does not count in the stars of the shop either. */
export async function hideReview(staffId: string, id: string, isHidden: boolean) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.laundryReview.updateMany({ where: { orderId: id, isHidden: !isHidden }, data: { isHidden } })
    if (!count) return
    const { shopId, stars } = await tx.laundryReview.findUniqueOrThrow({ where: { orderId: id } })
    const by = isHidden ? -1 : 1
    await tx.laundryShop.update({ where: { id: shopId }, data: { ratingSum: { increment: by * stars }, ratingCount: { increment: by } } })
  })
  await recordAudit(staffId, 'laundry.review.hide', 'laundry_review', id, { isHidden })
  return reviews()
}
export async function replyToReview(shopId: string, id: string, reply: string) {
  const { count } = await db.laundryReview.updateMany({ where: { orderId: id, shopId }, data: { reply } })
  if (!count) throw ApiError.notFound('Review')
}
