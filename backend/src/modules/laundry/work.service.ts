import type { z } from 'zod'
import type { Address } from '@contracts/addresses'
import { billOf, nextStage, services, stagesOf, type Found, type ItemStage, type LaundryState, type OrderDto, type ServiceId, type Unit, type Window } from '@contracts/laundry'
import type {
  addAppointmentSchema, AddFound, CalendarDto, calendarQuerySchema, CheckedInspect, checkItemSchema, closeAppointmentSchema, finishVisitSchema, moveItemSchema, Pack, PartnerOrder, Scan, sendOutSchema, shopListSchema, TakeMoney, WorkItem,
} from '@contracts/laundry/partner'
import { can, seesOnlyOwn } from '@contracts/laundry/partner'
import { isOver, laundryStates } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { addDays, startOfDate } from '@/core/booking/hours'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { getCaptainPay } from '@/core/settings/captain-pay'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { isBusy, staffWho, type Access } from './access'
import { openForShop } from './claims.open'
import { worth } from './coupons.service'
import { bookJourney, addBags, handOver, labels, openTask, wasDone } from './custody'
import { calls, closeTasksAndTell } from './dispatch.service'
import { laundryFlow } from './laundry.flow'
import { applyQuote, returnUnprocessed } from './orders.service'
import { leftOf, lockPlan } from './plans.left'
import { gramsOf, priceLines, quantityProblem } from './pricing'
import { compareBags, firstWindow, HOUR, mixedBps, needsApproval, netGrams, unexplained, windowsOn, windowStart } from './rules'
import { commissionOf, getSettings } from './settings.service'
import { timesOf, withShop } from './shops.service'
import { canStart, cardDto, dueOf, findOrder, isRunning, itemDto, lock, MODULE, orderDto, peopleOf, personOf, refuse, small, totalOf, undoBill, type Tx, type Whole } from './store'
import { askCaptains, moment, tellCustomer } from './tell'

/** What a shop does with its orders, from the first answer to the last bag. */

type Move = { access: Access; id: string; to: LaundryState; reason?: string; alsoSave?: (tx: Tx) => Promise<void> }
const step = ({ access, id, to, reason, alsoSave }: Move) => changeOrderStatus({ module: MODULE, flow: laundryFlow, id, to, actorId: access.accountId, ...(reason ? { reason } : {}), ...(alsoSave ? { alsoSave } : {}) })

const inShop: readonly LaundryState[] = ['processing', 'quality_check']
/** Being worked on. A part of an order that is brought back in two parts can be, while the other part is on its way. */
const isWorkedOn = { OR: [{ order: { status: { in: [...inShop] } } }, { hasSplitConsent: true, order: { status: { in: ['ready', 'out_for_delivery'] } } }] } satisfies Prisma.LaundryOrderWhereInput

/** People who do the work see only what is given to them, and the washing that nobody has taken yet. */
function scopeOf({ shopId, role, staffId }: Access): Prisma.LaundryOrderWhereInput {
  if (!seesOnlyOwn(role) || !staffId) return { shopId }
  if (role === 'production') return { shopId, OR: [{ items: { some: { staffId } } }, { items: { some: { staffId: null } }, kind: 'collect', AND: [isWorkedOn] }] }
  return { shopId, OR: [{ assignedStaffId: staffId }, { items: { some: { staffId } } }, { tasks: { some: { staffId } } }, { appointments: { some: { staffId } } }] }
}

const find = (access: Access, id: string) => findOrder(scopeOf(access), id)
const statusOf = (row: Whole) => row.order.status as LaundryState

/** Who washes and irons needs the items and the care, not the customer, the address or the money. */
const withoutPrivate = (dto: OrderDto): OrderDto => ({
  ...dto, pickupAddress: null, returnAddress: null, totalPaise: 0, duePaise: 0, estimatePaise: 0, paidPaise: 0, refundPaise: 0, coveredPaise: 0, preferencePaise: 0, cancelRefundPaise: 0, spendLimitPaise: 0, spentPaise: 0,
  bill: { servicePaise: 0, pickupPaise: 0, returnPaise: 0, platformPaise: 0, discountPaise: 0, totalPaise: 0 }, items: dto.items.map((item) => ({ ...item, pricePaise: 0, linePaise: 0 })), quotes: [], claims: [], tasks: [], review: null,
})

export async function get(access: Access, id: string): Promise<PartnerOrder> {
  const row = await find(access, id)
  const isTailor = row.items.some(({ service }) => service === 'tailoring' || service === 'alterations')
  const [dto, people, weighings, workLogs, measurements] = await Promise.all([
    orderDto(row, false), peopleOf([row.order.customerId]), db.laundryWeighing.findMany({ where: { orderId: id }, orderBy: { createdAt: 'asc' } }), db.laundryWorkLog.findMany({ where: { orderId: id }, orderBy: { createdAt: 'asc' }, take: 500 }),
    // Only for tailoring, and only while the customer shares them with this shop.
    isTailor && can(access.role, 'visit') ? db.laundryMeasurement.findMany({ where: { customerId: row.order.customerId, sharedWith: { has: access.shopId } } }) : [],
  ])
  const isPrivate = access.role === 'production'
  return {
    ...(isPrivate ? withoutPrivate(dto) : dto), customer: isPrivate ? { name: '', phone: '' } : personOf(row, people), assignedStaffId: row.assignedStaffId, offlinePaise: isPrivate ? 0 : row.offlinePaise,
    weighings: weighings.map(({ itemId, grossGrams, tareGrams, createdAt }) => ({ itemId, grossGrams, tareGrams, at: createdAt.toISOString() })),
    workLogs: workLogs.map((log) => ({ itemId: log.itemId, from: log.fromStage as ItemStage, to: log.toStage as ItemStage, isRework: log.isRework, note: log.note, at: log.createdAt.toISOString() })),
    measurements: measurements.map(({ label, unit, values }) => ({ label, unit: unit as 'cm', values: values as Record<string, number> })),
  }
}

const groups: Record<z.infer<typeof shopListSchema>['group'], Prisma.LaundryOrderWhereInput> = {
  new: { order: { status: 'pending' } }, pickup: { kind: 'collect', order: { status: { in: ['accepted', 'collected'] } } }, received: { order: { status: { in: ['received', 'arrived'] } } }, approval: { order: { status: { in: ['awaiting_approval', 'confirmed'] } } },
  processing: { order: { status: { in: ['processing', 'quality_check'] } } }, ready: { order: { status: { in: ['ready', 'return_requested'] } } }, out: { order: { status: { in: ['out_for_delivery', 'returning', 'delivered'] } } },
  visits: { kind: 'visit', order: { status: { in: laundryStates.filter((state) => !isOver(state)) } } }, done: { order: { status: 'completed' } }, cancelled: { order: { status: { in: ['cancelled', 'declined', 'expired', 'returned'] } } },
  late: { order: { status: { in: laundryStates.filter((state) => !isOver(state) && state !== 'delivered') } } },
}
export const lateBefore = () => new Date(Date.now() - 2 * HOUR)
export async function list(access: Access, { group, search }: z.infer<typeof shopListSchema>) {
  const word = search.trim()
  const people = word ? await db.account.findMany({ where: { role: 'customer', OR: [{ phone: { contains: word } }, { name: { contains: word, mode: 'insensitive' } }] }, select: { id: true }, take: 200 }) : []
  const rows = await db.laundryOrder.findMany({
    where: {
      AND: [
        scopeOf(access), groups[group], group === 'late' ? { dueAt: { lt: lateBefore() } } : {},
        word ? { OR: [{ number: { contains: word.toUpperCase() } }, { guestPhone: { contains: word } }, { guestName: { contains: word, mode: 'insensitive' } }, { order: { customerId: { in: people.map(({ id }) => id) } } }] } : {},
      ],
    },
    include: small, orderBy: group === 'done' || group === 'cancelled' ? { createdAt: 'desc' } : [{ dueAt: 'asc' }], take: 200,
  })
  return rows.map(cardDto)
}

/** Every item that is being worked on, the earliest promise first. */
export async function workboard(access: Access): Promise<WorkItem[]> {
  const { shopId, role, staffId } = access
  const rows = await db.laundryItem.findMany({
    where: { isAccepted: true, stage: { not: 'packed' }, order: { shopId, kind: 'collect', ...isWorkedOn }, ...(seesOnlyOwn(role) && staffId ? { OR: [{ staffId }, { staffId: null }] } : {}) },
    include: { bag: true, order: true }, orderBy: [{ order: { dueAt: 'asc' } }, { createdAt: 'asc' }], take: 500,
  })
  return rows.map(({ order, ...item }) => ({
    orderId: item.orderId, number: order.number, dueAt: order.dueAt.toISOString(), isExpress: order.isExpress, preferences: order.preferences as WorkItem['preferences'], note: order.note, item: { ...itemDto(item), pricePaise: 0, linePaise: 0 },
  }))
}

/** Visits, fittings and measuring between two days. A professional sees their own. */
export async function calendar({ shopId, role, staffId }: Access, { from, to }: z.infer<typeof calendarQuerySchema>): Promise<CalendarDto> {
  const span = { gte: new Date(startOfDate(from)), lt: new Date(startOfDate(addDays(to, 1))) }
  const isOwn = seesOnlyOwn(role) && staffId !== null
  const [visits, appointments] = await Promise.all([
    db.laundryOrder.findMany({ where: { shopId, kind: 'visit', startAt: span, order: { status: { notIn: ['cancelled', 'declined', 'expired'] } }, ...(isOwn ? { assignedStaffId: staffId } : {}) }, include: small, orderBy: { startAt: 'asc' }, take: 300 }),
    db.laundryAppointment.findMany({ where: { startAt: span, status: { not: 'cancelled' }, order: { shopId }, ...(isOwn ? { staffId } : {}) }, include: { order: { include: { order: { select: { customerId: true } } } } }, orderBy: { startAt: 'asc' }, take: 300 }),
  ])
  const people = await peopleOf([...visits.map(({ order }) => order.customerId), ...appointments.map(({ order }) => order.order.customerId)])
  return {
    visits: visits.map((row) => {
      const address = row.pickupAddress as Address | null
      return { ...cardDto(row), customerName: personOf(row, people).name, address: address ? [address.line, address.landmark, address.city].filter(Boolean).join(', ') : '', assignedStaffId: row.assignedStaffId }
    }),
    appointments: appointments.map((one) => ({
      id: one.id, kind: one.kind as 'fitting', place: one.place as 'shop', startAt: one.startAt.toISOString(), status: one.status as 'planned', notes: one.notes, orderId: one.orderId, number: one.order.number, customerName: personOf(one.order, people).name, staffId: one.staffId,
    })),
  }
}

/* ---------- The first answer ---------- */

export async function accept(access: Access, id: string) {
  const [row, { delivery }] = await Promise.all([find(access, id), getCaptainPay()])
  let taskId = ''
  await step({
    access, id, to: 'accepted',
    alsoSave: async (tx) => {
      if (row.kind === 'collect' && row.pickupBy !== 'counter') taskId = (await openTask(tx, delivery, row, 'pickup', row.startAt)).id
    },
  })
  if (taskId) askCaptains(taskId)
  tellCustomer(id, 'Order accepted', row.kind === 'visit' ? `A professional comes on ${moment(row.startAt)}.` : row.pickupBy === 'counter' ? 'Bring your things to the shop.' : `We collect it on ${moment(row.startAt)}.`)
  return get(access, id)
}
/** Before anything was collected. All of the money goes back. */
export async function decline(access: Access, id: string, reason: string) {
  const row = await find(access, id)
  const isPending = statusOf(row) === 'pending'
  await step({ access, id, to: isPending ? 'declined' : 'cancelled', reason, alsoSave: async (tx) => void (await undoBill(tx, id, 0, `Laundry order ${row.number} was declined`)) })
  await closeTasksAndTell(id)
  tellCustomer(id, 'The shop cannot do it', `${reason} Choose another shop. Nothing was charged.`)
  return get(access, id)
}

/* ---------- Bags come in and go out ---------- */

/** The customer brings it to the counter. */
export async function receiveAtCounter(access: Access, id: string, count: number, operation: string) {
  if (await wasDone(operation)) return get(access, id)
  const row = await find(access, id)
  if (row.pickupBy !== 'counter') {
    // They came by themselves before a rider did.
    if (row.tasks.some(({ leg, status }) => leg === 'pickup' && status === 'carrying')) throw refuse('A rider has these bags. Scan them when the rider comes.')
  }
  const codes = labels('B', count)
  await step({
    access, id, to: 'received',
    alsoSave: async (tx) => {
      await addBags(tx, id, codes, 'in', 'customer')
      await handOver(tx, { orderId: id, from: 'customer', to: 'shop', toId: access.accountId, bagCodes: codes, proof: 'counter', operation })
    },
  })
  await closeTasksAndTell(id)
  tellCustomer(id, 'We have your things', `${count} ${count === 1 ? 'bag' : 'bags'}. We check them and send you the final price.`)
  return get(access, id)
}

/** A rider brings bags: collected ones, or those of a delivery that did not work out. Only scanned bags are received. */
export async function takeIn(access: Access, taskId: string, { bagCodes, note, operation }: Scan) {
  const task = await db.laundryTask.findFirst({ where: { id: taskId, order: { shopId: access.shopId } }, include: { order: { include: { order: true, bagList: true } } } })
  if (!task) throw ApiError.notFound('Journey')
  const id = task.orderId
  if (await wasDone(operation)) return get(access, id)
  if (task.status !== 'carrying') throw refuse('The rider does not carry anything of this order.')
  const holderId = task.driverId ?? task.staffId
  const expected = task.order.bagList.filter((bag) => bag.holder === 'rider' && task.bagCodes.includes(bag.code)).map(({ code }) => code)
  const { missing, unknown } = compareBags(expected, bagCodes)
  if (unknown.length) throw refuse(`${unknown.join(', ')} does not belong to this order. Stop and check the label.`, 'UNKNOWN_BAG')
  const scanned = expected.filter((code) => bagCodes.includes(code))
  const save = async (tx: Tx) => {
    await handOver(tx, { orderId: id, taskId, from: 'rider', fromId: holderId, to: 'shop', toId: access.accountId, bagCodes: scanned, proof: 'scan', note, operation })
    // A bag that did not arrive stays with its last holder, and our team is told.
    if (missing.length) await tx.laundryBag.updateMany({ where: { orderId: id, code: { in: missing } }, data: { isMissing: true } })
    else {
      await tx.laundryTask.update({ where: { id: taskId }, data: { status: task.leg === 'pickup' ? 'done' : 'failed', doneAt: new Date() } })
      await bookJourney(tx, taskId)
    }
  }
  if (missing.length) {
    await db.$transaction(save)
    await openForShop(id, access.accountId, 'lost_bag', `Bag ${missing.join(', ')} did not reach the shop.${note ? ` ${note}` : ''}`)
    return get(access, id)
  }
  const to = ({ collected: 'received', out_for_delivery: 'ready', returning: 'return_requested' } as Partial<Record<string, LaundryState>>)[task.order.order.status]
  if (to) await step({ access, id, to, reason: task.failReason || note, alsoSave: save })
  else await db.$transaction(save)
  if (task.leg === 'pickup') tellCustomer(id, 'Your bags are in the shop', 'We check them and send you the final price.')
  return get(access, id)
}

/** Opens the journey back, or a pickup at the counter. Only bags that are packed and in the shop can go. */
export async function sendOut(access: Access, id: string, { bagCodes, staffId, window }: z.infer<typeof sendOutSchema>) {
  const row = await find(access, id)
  const status = statusOf(row)
  if (status !== 'ready' && status !== 'return_requested') throw refuse('Pack it first.')
  if (row.tasks.some((task) => task.leg === 'return' && isRunning(task.status))) throw refuse('A journey is planned already.', 'ALREADY_PLANNED')
  if (row.tasks.some((task) => task.leg === 'pickup' && task.status === 'carrying')) throw refuse('The rider still has the bags. Scan them first.')
  if (staffId) await staffWho(access.shopId, staffId, 'ride')
  if (row.returnBy !== 'counter' && !row.returnAddress) throw refuse('This order has no address to bring it to.')
  if (staffId && row.returnBy !== 'own') throw refuse('This order is brought back by an Infinity rider.')
  const inShop = row.bagList.filter((bag) => bag.holder === 'shop' && bag.kind === (status === 'ready' ? 'out' : 'in')).map(({ code }) => code)
  const codes = bagCodes.length ? bagCodes : inShop
  if (!codes.length || compareBags(inShop, codes).unknown.length) throw refuse('Choose bags that are packed and in the shop.')
  const at = window ? new Date(windowStart(window.day, window.hour)) : new Date(Math.max(row.dueAt.getTime(), Date.now()))
  const { delivery } = await getCaptainPay()
  const task = await db.$transaction(async (tx) => {
    await lock(tx, id)
    return openTask(tx, delivery, row, 'return', at, codes, staffId)
  })
  if (task.by === 'infinity') askCaptains(task.id)
  tellCustomer(id, row.returnBy === 'counter' ? 'Ready at the shop' : 'Ready for you', row.returnBy === 'counter' ? 'Bring the code that is in your order.' : `We bring it on ${moment(at)}.`)
  return get(access, id)
}
/** Asks the captains once more, at most every 30 seconds. */
export async function askAgain(access: Access, taskId: string) {
  const task = await db.laundryTask.findFirst({ where: { id: taskId, order: { shopId: access.shopId } } })
  if (!task) throw ApiError.notFound('Journey')
  if (task.by !== 'infinity' || task.status !== 'open') throw refuse('This journey has a rider already.')
  calls.resend(taskId, null)
  askCaptains(taskId)
  return get(access, task.orderId)
}
export async function giveTask(access: Access, taskId: string, staffId: string | null) {
  if (staffId) await staffWho(access.shopId, staffId, 'ride')
  const { count } = await db.laundryTask.updateMany({
    where: { id: taskId, by: 'own', status: { in: ['open', 'assigned', 'arrived'] }, order: { shopId: access.shopId } }, data: { staffId, status: staffId ? 'assigned' : 'open', assignedAt: staffId ? new Date() : null, arrivedAt: null },
  })
  if (!count) throw refuse('This journey cannot be given to someone else now.')
  return get(access, (await db.laundryTask.findUniqueOrThrow({ where: { id: taskId } })).orderId)
}

/** The shop scans each bag out to the rider. A label of another order stops it. */
export async function handOut(access: Access, taskId: string, { bagCodes, note, operation }: Scan) {
  const task = await db.laundryTask.findFirst({ where: { id: taskId, leg: 'return', order: { shopId: access.shopId } }, include: { order: { include: { order: true } } } })
  if (!task) throw ApiError.notFound('Journey')
  const id = task.orderId
  if (await wasDone(operation)) return get(access, id)
  if (task.by === 'counter') throw refuse('Ask the customer for the code.')
  if (!['assigned', 'arrived'].includes(task.status)) throw refuse('No rider has taken this journey yet.')
  const { missing, unknown } = compareBags(task.bagCodes, bagCodes)
  if (missing.length || unknown.length) throw refuse(unknown.length ? `${unknown.join(', ')} does not belong to this journey. Stop and check the label.` : `Scan ${missing.join(', ')} too.`, 'WRONG_BAGS')
  await step({
    access, id, to: task.order.order.status === 'return_requested' ? 'returning' : 'out_for_delivery',
    alsoSave: async (tx) => {
      const { count } = await tx.laundryTask.updateMany({ where: { id: taskId, status: { in: ['assigned', 'arrived'] } }, data: { status: 'carrying' } })
      if (!count) throw refuse('This journey was just updated. Please refresh.', 'ORDER_CHANGED')
      await handOver(tx, { orderId: id, taskId, from: 'shop', to: 'rider', toId: task.driverId ?? task.staffId, bagCodes: task.bagCodes, proof: 'scan', note, operation })
    },
  })
  tellCustomer(id, 'On the way to you', 'Say the delivery code only when you have counted your bags.')
  return get(access, id)
}

/** The customer fetches it. The money comes first, then the code. */
export async function releaseAtCounter(access: Access, taskId: string, code: string, operation: string) {
  const task = await db.laundryTask.findFirst({ where: { id: taskId, by: 'counter', leg: 'return', order: { shopId: access.shopId } }, include: { order: { include: { order: true, items: true } } } })
  if (!task) throw ApiError.notFound('Pickup at the counter')
  const { orderId: id, order } = task
  if (await wasDone(operation)) return get(access, id)
  const isUnprocessed = order.order.status === 'return_requested'
  if (!isUnprocessed && dueOf(order) > 0) throw refuse(`Rs ${(dueOf(order) / 100).toFixed(2)} is still to pay.`, 'NOT_PAID')
  if (!isUnprocessed && order.items.some(({ isAccepted, stage }) => isAccepted && stage !== 'packed')) throw refuse('A part of this order is still being worked on.')
  if (task.wrongCodes >= 5) throw refuse('Too many wrong codes. Contact support.', 'TOO_MANY_CODES')
  if (code !== task.code) {
    await db.laundryTask.update({ where: { id: taskId }, data: { wrongCodes: { increment: 1 } } })
    throw ApiError.validation({ code: 'This code is not right.' })
  }
  await step({
    access, id, to: isUnprocessed ? 'returned' : 'delivered',
    alsoSave: async (tx) => {
      await tx.laundryTask.update({ where: { id: taskId }, data: { status: 'done', doneAt: new Date() } })
      await handOver(tx, { orderId: id, taskId, from: 'shop', to: 'customer', bagCodes: task.bagCodes, proof: 'counter', operation })
    },
  })
  return get(access, id)
}

/* ---------- Inspection ---------- */

/** What was found, what it costs now, and whether the customer has to say yes again. */
export async function inspect(access: Access, id: string, input: CheckedInspect) {
  const row = await find(access, id)
  const status = statusOf(row)
  if (status !== 'received' && status !== 'arrived') throw refuse(status === 'awaiting_approval' ? 'The customer is looking at your quote now.' : 'This order cannot be inspected now.')
  if (status === 'received' && row.bagList.some(({ isMissing }) => isMissing)) throw refuse('A bag is missing. Wait until it is found or our team has decided.', 'BAG_MISSING')
  const shop = await db.laundryShop.findUniqueOrThrow({ where: { id: access.shopId }, include: withShop })
  const settings = await getSettings()
  const ids = input.items.flatMap(({ itemId }) => itemId ?? [])
  if (new Set(ids).size !== ids.length || row.items.some((item) => !ids.includes(item.id))) throw ApiError.validation({ items: 'Say for each item what you found.' })

  const found = input.items.map((one, i) => {
    const wrong = (message: string) => ApiError.validation({ [`items.${i}`]: message })
    const item = one.itemId ? row.items.find((known) => known.id === one.itemId) : undefined
    if (one.itemId && !item) throw ApiError.notFound('Item')
    // The price that was agreed stays, also when the shop has changed its list since.
    const kept = item && item.rateId === one.rateId && item.service === one.service ? item : undefined
    const rate = kept ?? shop.rates.find((known) => known.id === one.rateId && known.service === one.service)
    const name = one.name || rate?.name || ''
    if (!name) throw wrong('Enter a name.')
    if (one.isAccepted && !rate && one.quotePaise === null) throw wrong(`Enter a price for ${name}.`)
    if (one.isAccepted && rate?.unit === 'quote' && one.quotePaise === null) throw wrong(`Enter the price for ${name}.`)
    if (!one.isAccepted && one.refusal.length < 3) throw wrong(`Say why ${name} cannot be done.`)
    const unit = (rate?.unit ?? 'piece') as Unit
    const net = one.grossGrams === null ? null : netGrams(one.grossGrams, one.tareGrams)
    if (one.grossGrams !== null && net === null) throw wrong('The bag weighs more than all of it. Check the scale.')
    const quantity = unit === 'kg' && net !== null ? net : one.quantity
    const problem = one.isAccepted ? quantityProblem(unit, quantity) : ''
    if (problem) throw wrong(`${name}: ${problem}`)
    if (services[one.service].isTagged && one.isAccepted && status === 'received' && !one.tag) throw wrong(`Put a tag on ${name} and enter it.`)
    return { ...one, item, name, unit, quantity, rate: { unit, pricePaise: rate?.pricePaise ?? 0, expressPaise: rate?.expressPaise ?? 0, minimum: rate?.minimum ?? 0 } }
  })
  const tags = found.flatMap(({ tag }) => tag || [])
  if (new Set(tags).size !== tags.length) throw ApiError.validation({ items: 'Two items have the same tag.' })

  const accepted = found.filter(({ isAccepted }) => isAccepted)
  const dueAt = input.due ? new Date(windowStart(input.due.day, input.due.hour)) : row.dueAt
  if (input.due && !windowsOn(timesOf(shop), input.due.day, Date.now()).includes(input.due.hour)) throw ApiError.validation({ due: 'The shop is not open then.' })

  let version = 0
  let isAsked = true
  await step({
    access, id, to: 'awaiting_approval', reason: input.reason,
    alsoSave: async (tx) => {
      const now = await lock(tx, id)
      if (now.subscriptionId) await lockPlan(tx, now.subscriptionId)
      const plan = now.subscriptionId ? await leftOf(tx, now.subscriptionId, row.order.customerId, now.shopId, id) : undefined
      const priced = priceLines(accepted.map((one) => ({ service: one.service, rate: one.rate, quantity: one.quantity, quotePaise: one.quotePaise })), { isOn: now.isExpress, surchargeBps: now.expressBps }, plan)
      const lineOf = (one: (typeof found)[number]) => priced.lines[accepted.indexOf(one)] ?? { linePaise: 0, covered: 0 }
      const servicePaise = priced.lines.reduce((sum, { linePaise }) => sum + linePaise, 0) + (accepted.length ? now.preferencePaise : 0)
      const use = await tx.laundryCouponUse.findUnique({ where: { orderId: id }, include: { coupon: true } })
      const bill = billOf([servicePaise], { pickupPaise: now.pickupPaise, returnPaise: now.returnPaise, platformPaise: now.platformPaise, discountPaise: use ? worth(use.coupon, servicePaise) : 0 })
      const offerOf = (service: ServiceId) => shop.services.find((one) => one.service === service)?.commissionBps
      const terms = {
        coveredPaise: priced.coveredPaise, grams: Math.round(gramsOf(accepted.map(({ unit, quantity }) => ({ unit, quantity })))),
        commissionBps: mixedBps(accepted.map((one) => ({ paise: lineOf(one).linePaise || 1, bps: commissionOf(settings, one.service, offerOf(one.service)) }))),
      }
      // `before` is what the customer said, so its price is that of the booking and not of an earlier weighing.
      const firstLines = (row.quotes.at(-1)?.lines ?? []) as { itemId: string; beforePaise: number }[]
      const lines = []
      for (const one of found) {
        const { linePaise, covered } = lineOf(one)
        const data = {
          rateId: one.rateId, service: one.service, name: one.name, unit: one.unit, pricePaise: one.quotePaise ?? one.rate.pricePaise, expressPaise: one.rate.expressPaise, minimum: one.rate.minimum, accepted: one.quantity, received: one.pieces, linePaise,
          coveredBy: covered, tag: one.tag, color: one.color, material: one.material, condition: one.condition, photos: one.photos, components: one.components, isAccepted: one.isAccepted, refusal: one.refusal,
          bagId: row.bagList.find(({ code }) => code === one.bagCode)?.id ?? null,
        }
        const item = one.item ? await tx.laundryItem.update({ where: { id: one.item.id }, data }) : await tx.laundryItem.create({ data: { ...data, orderId: id, declared: 0, dueAt } })
        if (one.grossGrams !== null) await tx.laundryWeighing.create({ data: { orderId: id, itemId: item.id, grossGrams: one.grossGrams, tareGrams: one.tareGrams, photo: one.photos[0] ?? '', byId: access.accountId } })
        lines.push({ itemId: item.id, rateId: one.rateId, name: one.name, unit: one.unit, before: one.item?.declared ?? 0, quantity: one.quantity, beforePaise: firstLines.find(({ itemId }) => itemId === item.id)?.beforePaise ?? one.item?.linePaise ?? 0, pricePaise: linePaise, isAccepted: one.isAccepted, note: one.refusal || one.condition })
      }
      if (now.subscriptionId) await tx.laundryPlanUse.updateMany({ where: { orderId: id, status: 'held' }, data: { grams: priced.usedGrams, pieces: priced.usedPieces } })
      if (use) await tx.laundryCouponUse.update({ where: { orderId: id }, data: { paise: bill.discountPaise } })
      version = (row.quotes[0]?.version ?? 0) + 1
      const oldPaise = totalOf(now)
      isAsked = needsApproval(
        { isFirm: now.isFirm && !row.quotes.length, totalPaise: oldPaise, lines: row.items.map((item) => ({ itemId: item.id, rateId: item.rateId, quantity: item.declared, pricePaise: item.linePaise, isAccepted: true })) },
        { totalPaise: bill.totalPaise, isLater: dueAt > now.dueAt, hasRisk: input.risk !== '', lines }
      )
      await tx.laundryQuote.create({ data: { orderId: id, version, lines, bill: { ...bill, ...terms }, oldPaise, totalPaise: bill.totalPaise, dueAt, reason: input.reason, risk: input.risk, photos: input.photos, madeBy: access.accountId } })
    },
  })
  if (isAsked) tellCustomer(id, 'Your approval is needed', `We checked order ${row.number}. Look at the final price and say yes before we start.`)
  else {
    await step({ access, id, to: 'confirmed', reason: 'Same work, and not more than the estimate', alsoSave: (tx) => applyQuote(tx, id, version, { by: null, text: 'Covered by the first agreement' }) })
    tellCustomer(id, 'Checked', `Order ${row.number} is as you said. The price did not go up.`)
  }
  return get(access, id)
}

/** The shop cannot do it, or the customer never answered. Everything goes back as it came. */
export async function giveBack(access: Access, id: string, reason: string) {
  await find(access, id)
  await returnUnprocessed(id, access.accountId, reason)
  tellCustomer(id, 'Your things come back', reason)
  return get(access, id)
}

/* ---------- The work ---------- */

/** Nothing is washed before the customer agreed and it is paid, covered by a plan, or agreed as cash. */
export async function start(access: Access, id: string) {
  const row = await find(access, id)
  if (row.kind === 'visit') throw refuse('Enter the start code of the customer.')
  await step({
    access, id, to: 'processing',
    alsoSave: async (tx) => {
      if (!canStart(await lock(tx, id))) throw refuse('The customer has not paid yet.', 'NOT_PAID')
    },
  })
  tellCustomer(id, 'We started', `Ready by ${moment(row.dueAt)}.`)
  return get(access, id)
}

const canWork = (row: Whole) => inShop.includes(statusOf(row)) || (row.hasSplitConsent && ['ready', 'out_for_delivery'].includes(statusOf(row)))
function itemOf(row: Whole, access: Access, itemId: string) {
  const item = row.items.find(({ id }) => id === itemId)
  if (!item || (seesOnlyOwn(access.role) && item.staffId !== null && item.staffId !== access.staffId)) throw ApiError.notFound('Item')
  if (!canWork(row)) throw refuse('The work on this order has not started or is over.')
  if (!item.isAccepted) throw refuse('This item goes back without work.')
  return item
}
/** Every accepted item has reached the quality check, so the order has too. */
async function follow(access: Access, id: string) {
  const row = await find({ ...access, role: 'manager' }, id)
  if (statusOf(row) !== 'processing' || row.items.some(({ isAccepted, stage }) => isAccepted && stage !== 'quality_check' && stage !== 'packed')) return
  await step({ access, id, to: 'quality_check' })
}

export async function moveItem(access: Access, id: string, itemId: string, { to, staffId, note }: z.infer<typeof moveItemSchema>) {
  const row = await find(access, id)
  const item = itemOf(row, access, itemId)
  const from = item.stage as ItemStage
  if (staffId && can(access.role, 'manage')) await staffWho(access.shopId, staffId, 'work')
  const stages = stagesOf(item.service as ServiceId)
  if (to !== from && (stages.indexOf(to) <= stages.indexOf(from) || to === 'packed')) throw refuse(`After "${from.replaceAll('_', ' ')}" comes "${(nextStage(item.service as ServiceId, from) ?? 'packed').replaceAll('_', ' ')}".`, 'WRONG_STAGE')
  await db.$transaction(async (tx) => {
    const worker = staffId === undefined ? (item.staffId ?? access.staffId) : can(access.role, 'manage') ? staffId : item.staffId
    const { count } = await tx.laundryItem.updateMany({ where: { id: itemId, stage: from }, data: { stage: to, staffId: worker } })
    if (!count) throw refuse('Someone just moved this item. Please refresh.', 'ORDER_CHANGED')
    if (to !== from) await tx.laundryWorkLog.create({ data: { orderId: id, itemId, fromStage: from, toStage: to, isRework: item.isRework, note, byId: access.accountId } })
  })
  await follow(access, id)
  return get(access, id)
}

export async function checkItem(access: Access, id: string, itemId: string, { isGood, note, photo, backTo }: z.infer<typeof checkItemSchema>) {
  const row = await find(access, id)
  const item = itemOf(row, access, itemId)
  if (item.stage !== 'quality_check') throw refuse('This item is not at the quality check.')
  const work = services[item.service as ServiceId].work
  const to = isGood ? 'quality_check' : (backTo ?? work[0]!)
  if (!isGood && !work.includes(to)) throw ApiError.validation({ backTo: 'Choose a step of this service.' })
  const save = async (tx: Tx) => {
    const { count } = await tx.laundryItem.updateMany({ where: { id: itemId, stage: 'quality_check' }, data: { stage: to, isChecked: isGood, ...(isGood ? {} : { isRework: true }) } })
    if (!count) throw refuse('Someone just moved this item. Please refresh.', 'ORDER_CHANGED')
    await tx.laundryWorkLog.create({ data: { orderId: id, itemId, fromStage: 'quality_check', toStage: to, isRework: !isGood, note: note || 'Good', photo, byId: access.accountId } })
  }
  // Done again without a charge: the bill does not change.
  if (!isGood && statusOf(row) === 'quality_check') await step({ access, id, to: 'processing', reason: `Again: ${item.name}`, alsoSave: save })
  else await db.$transaction(save)
  return get(access, id)
}

/** Every piece that came in must be in a bag, go back as it came, or be reported as missing. */
export async function pack(access: Access, id: string, { bags }: Pack) {
  const row = await find(access, id)
  if (!canWork(row)) throw refuse('This order cannot be packed now.')
  const entries = bags.flatMap(({ code, items }) => items.map((one) => ({ ...one, code })))
  const seen = new Set<string>()
  for (const { itemId } of entries) {
    const item = row.items.find((known) => known.id === itemId)
    if (!item) throw ApiError.notFound('Item')
    if (item.isAccepted && (item.stage !== 'quality_check' || !item.isChecked)) throw refuse(`${item.name} has not passed the quality check yet.`, 'NOT_CHECKED')
    seen.add(itemId)
  }
  const isWhole = row.items.every((item) => seen.has(item.id) || item.stage === 'packed')
  if (!isWhole && !row.hasSplitConsent) throw refuse('Pack all items together. The customer can agree in the app to get a part first.', 'NOT_ALL_ITEMS')
  const sum = (itemId: string, field: 'packed' | 'returned' | 'missing') => entries.filter((one) => one.itemId === itemId).reduce((total, one) => total + one[field], 0)
  const wrong = unexplained([...seen].map((itemId) => ({ id: itemId, received: row.items.find((item) => item.id === itemId)!.received, packed: sum(itemId, 'packed'), returned: sum(itemId, 'returned'), missing: sum(itemId, 'missing') })))[0]
  if (wrong) throw refuse(`${row.items.find((item) => item.id === wrong.id)!.name}: ${wrong.received} came in, but you have ${wrong.packed + wrong.returned + wrong.missing}. Count again.`, 'COUNT_WRONG')

  const save = async (tx: Tx) => {
    await addBags(tx, id, bags.map(({ code }) => code), 'out', 'shop')
    for (const { code, rack, items } of bags) {
      const bag = await tx.laundryBag.update({ where: { orderId_code: { orderId: id, code } }, data: { rack } })
      for (const { itemId } of items) {
        await tx.laundryItem.update({ where: { id: itemId }, data: { bagId: bag.id, stage: 'packed', packed: sum(itemId, 'packed'), returned: sum(itemId, 'returned'), missing: sum(itemId, 'missing') } })
        await tx.laundryWorkLog.create({ data: { orderId: id, itemId, fromStage: 'quality_check', toStage: 'packed', note: `Bag ${code}${rack ? `, rack ${rack}` : ''}`, byId: access.accountId } })
      }
    }
  }
  const status = statusOf(row)
  if (status === 'processing') await step({ access, id, to: 'quality_check' })
  if (status === 'processing' || status === 'quality_check') await step({ access, id, to: 'ready', alsoSave: save })
  else await db.$transaction(save)
  const lost = entries.filter(({ missing }) => missing > 0).map(({ itemId, missing }) => `${missing} x ${row.items.find((item) => item.id === itemId)!.name}`)
  if (lost.length) await openForShop(id, access.accountId, 'missing', `Not found when packing: ${lost.join(', ')}.`)
  return get(access, id)
}

/* ---------- Visits at home ---------- */

export async function arrive(access: Access, id: string) {
  const row = await find(access, id)
  if (row.kind !== 'visit') throw refuse('This is not a visit.')
  await step({ access, id, to: 'arrived' })
  tellCustomer(id, 'The professional is here', 'Check the work together. Say the start code only when you agree with the price.')
  return get(access, id)
}
export async function startVisit(access: Access, id: string, code: string) {
  const row = await find(access, id)
  if (row.kind !== 'visit') throw refuse('This is not a visit.')
  if (code !== row.startCode) throw ApiError.validation({ code: 'Ask the customer for the start code.' })
  await step({
    access, id, to: 'processing',
    alsoSave: async (tx) => {
      if (!canStart(await lock(tx, id))) throw refuse('The customer has not paid yet.', 'NOT_PAID')
      await tx.laundryItem.updateMany({ where: { orderId: id, isAccepted: true }, data: { stage: 'working' } })
    },
  })
  return get(access, id)
}
/** Expenses of a concierge task never go above the limit of the customer. */
export async function finishVisit(access: Access, id: string, { photos, note, spentPaise }: z.infer<typeof finishVisitSchema>) {
  const row = await find(access, id)
  if (row.kind !== 'visit') throw refuse('This is not a visit.')
  if (spentPaise > row.spendLimitPaise) throw ApiError.validation({ spentPaise: `The customer allowed up to Rs ${row.spendLimitPaise / 100}.` })
  if (spentPaise && !photos.length) throw ApiError.validation({ photos: 'Add a photo of the receipt.' })
  await step({
    access, id, to: 'completed', reason: note,
    alsoSave: async (tx) => {
      await lock(tx, id)
      const now = await tx.laundryOrder.update({ where: { orderId: id }, data: { spentPaise, photos: { push: photos } } })
      await tx.order.update({ where: { id }, data: { totalPaise: totalOf(now) } })
      const due = dueOf(now)
      if (due && now.payBy === 'cash') {
        await tx.laundryReceipt.create({ data: { orderId: id, shopId: access.shopId, method: 'cash', amountPaise: due, note: 'Taken at the visit', takenBy: access.accountId, operation: `visit:${id}` } })
        await tx.laundryOrder.update({ where: { orderId: id }, data: { paidPaise: { increment: due }, offlinePaise: { increment: due } } })
      }
      await tx.laundryItem.updateMany({ where: { orderId: id, isAccepted: true }, data: { stage: 'packed' } })
    },
  })
  tellCustomer(id, 'Done', 'Look at the work. You can report a problem or rate it in the order.')
  return get(access, id)
}
export async function assign(access: Access, id: string, staffId: string | null) {
  const row = await find(access, id)
  if (staffId) {
    await staffWho(access.shopId, staffId, 'visit')
    if (await isBusy(staffId, row.startAt, id)) throw ApiError.validation({ staffId: 'This person is somewhere else then.' })
  }
  await db.laundryOrder.update({ where: { orderId: id }, data: { assignedStaffId: staffId } })
  return get(access, id)
}

/* ---------- Things in the pockets ---------- */

const inHouse: readonly string[] = ['received', 'awaiting_approval', 'confirmed', 'processing', 'quality_check', 'ready', 'return_requested']
/** Written down at once, so nobody has to remember it. The customer hears it from us, without details on a locked phone. */
export async function addFound(access: Access, id: string, { name, photos }: AddFound) {
  await find(access, id)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const { status } = await tx.order.findUniqueOrThrow({ where: { id }, select: { status: true } })
    if (!inHouse.includes(status)) throw refuse('The bags are not in the shop.')
    const found = row.found as Found[]
    if (found.length >= 20) throw refuse('At most 20 things for one order.')
    await tx.laundryOrder.update({ where: { orderId: id }, data: { found: [...found, { name, photos, at: new Date().toISOString(), by: access.accountId }] } })
  })
  tellCustomer(id, 'We found something of yours', 'It was in your laundry. We keep it safe and give it back with your order.')
  return get(access, id)
}

/* ---------- Dates ---------- */

/** The customer hears it before the promise is broken, not after. The first promise stays on the order. */
export async function newDue(access: Access, id: string, due: Window, reason: string) {
  const row = await find(access, id)
  if (isOver(statusOf(row)) || statusOf(row) === 'delivered') throw refuse('This order is over.')
  const shop = await db.laundryShop.findUniqueOrThrow({ where: { id: access.shopId }, include: withShop })
  if (!windowsOn(timesOf(shop), due.day, Date.now()).includes(due.hour)) throw ApiError.validation({ due: 'The shop is not open then.' })
  const dueAt = new Date(windowStart(due.day, due.hour))
  await db.$transaction([
    db.laundryOrder.update({ where: { orderId: id }, data: { dueAt } }), db.laundryItem.updateMany({ where: { orderId: id }, data: { dueAt } }), db.laundryTask.updateMany({ where: { orderId: id, leg: 'return', status: 'open' }, data: { windowAt: dueAt } }),
    db.orderEvent.create({ data: { orderId: id, fromStatus: row.order.status, toStatus: row.order.status, actorId: access.accountId, reason: `New time ${moment(dueAt)}: ${reason}` } }),
  ])
  tellCustomer(id, 'A new time for your order', `${moment(dueAt)}. ${reason}`)
  return get(access, id)
}
export const suggestDue = (shop: Parameters<typeof timesOf>[0], hours: number) => firstWindow(timesOf(shop), Date.now() + hours * HOUR)

export async function addAppointment(access: Access, id: string, { kind, place, day, hour, staffId }: z.infer<typeof addAppointmentSchema>) {
  const row = await find(access, id)
  if (isOver(statusOf(row))) throw refuse('This order is over.')
  if (staffId) await staffWho(access.shopId, staffId, 'visit')
  const startAt = new Date(windowStart(day, hour))
  if (startAt.getTime() < Date.now()) throw ApiError.validation({ day: 'Choose a time that is still to come.' })
  if (staffId && (await isBusy(staffId, startAt))) throw ApiError.validation({ staffId: 'This person is somewhere else then.' })
  await db.laundryAppointment.create({ data: { orderId: id, kind, place, startAt, staffId } })
  tellCustomer(id, kind === 'fitting' ? 'Your fitting' : 'Your measuring appointment', `${moment(startAt)}, ${place === 'home' ? 'at your home' : 'in the shop'}.`)
  return get(access, id)
}
export async function closeAppointment(access: Access, id: string, appointmentId: string, data: z.infer<typeof closeAppointmentSchema>) {
  await find(access, id)
  const { count } = await db.laundryAppointment.updateMany({ where: { id: appointmentId, orderId: id, status: 'planned' }, data })
  if (!count) throw ApiError.notFound('Appointment')
  return get(access, id)
}

/* ---------- Money at the counter ---------- */

/** Written down beside the order. It is in the hands of the shop, so it is never paid out by us. */
export async function takeMoney(access: Access, id: string, { amountPaise, method, note, operation }: TakeMoney) {
  await find(access, id)
  if (await db.laundryReceipt.count({ where: { operation } })) return get(access, id)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const { status } = await tx.order.findUniqueOrThrow({ where: { id }, select: { status: true } })
    if (['cancelled', 'declined', 'expired', 'returned', 'return_requested', 'returning', 'awaiting_approval'].includes(status)) throw refuse('Nothing is to pay for this order now.')
    if (amountPaise > dueOf(row)) throw ApiError.validation({ amountPaise: dueOf(row) ? `Only Rs ${(dueOf(row) / 100).toFixed(2)} is still to pay.` : 'This is already paid.' })
    await tx.laundryReceipt.create({ data: { orderId: id, shopId: access.shopId, method, amountPaise, note, takenBy: access.accountId, operation } })
    await tx.laundryOrder.update({ where: { orderId: id }, data: { paidPaise: { increment: amountPaise }, offlinePaise: { increment: amountPaise } } })
  })
  return get(access, id)
}
