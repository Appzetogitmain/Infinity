import { bookSchema } from '@contracts/laundry'
import type { Address } from '@contracts/addresses'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { preview } from './cart.service'
import { laundryFlow } from './laundry.flow'
import { book } from './orders.service'
import * as plans from './plans.service'
import { HOUR, MINUTE } from './rules'
import { getSettings } from './settings.service'
import { dueOf, MODULE, undoBill } from './store'
import { ASK_BEFORE, askCaptains, tellAccount, tellCustomer, tellShop } from './tell'

/**
 * Runs every minute. Each change checks the state again when it is made, so running twice or late changes nothing twice:
 * the flow refuses a step that was done, and a repeating pickup has one key for each day.
 */

type Work = () => Promise<unknown>

/** A shop that does not answer. The customer is free to choose another one, and never pays for the wait. */
async function unanswered(answerMinutes: number): Promise<Work[]> {
  const rows = await db.laundryOrder.findMany({ where: { createdAt: { lt: new Date(Date.now() - answerMinutes * MINUTE) }, order: { status: 'pending' } }, select: { orderId: true, number: true, shopId: true }, take: 100 })
  return rows.map(({ orderId, number, shopId }) => async () => {
    await changeOrderStatus({ module: MODULE, flow: laundryFlow, id: orderId, to: 'expired', reason: 'The shop did not answer', alsoSave: async (tx) => void (await undoBill(tx, orderId, 0, `Laundry order ${number} was not answered`)) })
    tellCustomer(orderId, 'The shop did not answer', 'Choose another shop. Nothing was charged.')
    tellShop(shopId, orderId, 'Order missed', `Order ${number} was not answered in time.`)
  })
}

/** Reminds of a quote, and later tells the shop to call. Silence is never a yes, and nothing starts by itself. */
async function waitingForYes(remindHours: number, escalateHours: number): Promise<Work[]> {
  const rows = await db.laundryOrder.findMany({ where: { order: { status: 'awaiting_approval' } }, include: { quotes: { orderBy: { version: 'desc' }, take: 1 } }, take: 300 })
  return rows.flatMap(({ orderId, number, shopId, remindedAt, quotes: [quote] }): Work[] => {
    if (!quote) return []
    const age = Date.now() - quote.createdAt.getTime()
    const seen = remindedAt ? remindedAt.getTime() - quote.createdAt.getTime() : -1
    const stage = age >= escalateHours * HOUR ? escalateHours : age >= remindHours * HOUR ? remindHours : 0
    if (!stage || seen >= stage * HOUR) return []
    return [async () => {
      // Marked first: a message that is lost is better than one every minute.
      const { count } = await db.laundryOrder.updateMany({ where: { orderId, remindedAt }, data: { remindedAt: new Date() } })
      if (!count) return
      tellCustomer(orderId, 'We wait for your answer', `Look at the final price of order ${number}. Nothing starts before you say yes.`)
      if (stage === escalateHours) tellShop(shopId, orderId, 'The customer has not answered', `Please call them about order ${number}. Keep the bags safe.`)
    }]
  })
}

/** Captains are asked again while nobody took a journey that begins soon. */
async function withoutRider(): Promise<Work[]> {
  const rows = await db.laundryTask.findMany({ where: { by: 'infinity', status: 'open', windowAt: { gt: new Date(Date.now() - 6 * HOUR), lte: new Date(Date.now() + ASK_BEFORE) } }, select: { id: true }, take: 200 })
  return rows.map(({ id }) => async () => askCaptains(id))
}

/** After the time for complaints the order is complete and the money of the shop is free. Not before a case is closed: what is done again has to be back first. */
async function delivered(claimHours: number): Promise<Work[]> {
  const before = new Date(Date.now() - claimHours * HOUR)
  const rows = await db.laundryOrder.findMany({
    where: { order: { status: 'delivered', updatedAt: { lt: before } }, claims: { none: { status: { not: 'closed' } } }, tasks: { none: { status: { in: ['open', 'assigned', 'arrived', 'carrying'] } } }, bagList: { none: { kind: 'out', holder: { not: 'customer' } } } }, take: 200,
  })
  return rows.filter((row) => dueOf(row) === 0).map(({ orderId }) => () => changeOrderStatus({ module: MODULE, flow: laundryFlow, id: orderId, to: 'completed' }))
}

/** The items of a case were done again and are back with the customer, so the case is closed. */
async function repeated(): Promise<Work[]> {
  const rows = await db.laundryClaim.findMany({ where: { status: 'decided', decision: 'rewash', order: { rewashes: { some: { order: { status: { in: ['delivered', 'completed'] } } } } } }, select: { id: true }, take: 100 })
  return rows.map(({ id }) => () => db.laundryClaim.updateMany({ where: { id, status: 'decided' }, data: { status: 'closed' } }))
}

/** One order for each day of a plan. When it would cost something or does not fit, the customer is asked instead. */
async function repeating(): Promise<Work[]> {
  return (await plans.pickupsToBook()).map(({ row, day }) => async () => {
    const key = `plan:${row.orderId}:${day}`
    const ask = async (why: string) => {
      // The day is marked as skipped, so the customer hears it once.
      await db.laundrySubscription.update({ where: { orderId: row.orderId }, data: { skipped: { push: day } } })
      tellAccount(row.customerId, key, 'Your laundry pickup needs you', `${why} Please book it in the app.`)
    }
    const rate = await db.laundryRate.findFirst({ where: { shopId: row.shopId, service: 'wash_fold', unit: 'kg', isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })
    if (!rate) return ask('The shop changed its prices.')
    const address = row.address as Address
    const wanted = {
      shopId: row.shopId, kind: 'collect' as const, isFirm: false, subscriptionId: row.orderId, pickupAddress: address, returnAddress: address, start: { day, hour: row.hour }, lines: [{ rateId: rate.id, quantity: 1000 }], expectedPaise: 0,
      note: 'Repeating pickup of the plan',
    }
    const seen = await preview(row.customerId, bookSchema.parse(wanted))
    if (seen.problem) return ask(seen.problem)
    if (seen.bill.totalPaise > 0) return ask('Your plan does not cover this pickup any more.')
    if (!seen.days.find((one) => one.day === day)?.hours.includes(row.hour)) return ask('Your usual time is full.')
    await book(row.customerId, bookSchema.parse(wanted), key, { subscriptionId: row.orderId, day })
  })
}

export async function sweepLaundry() {
  const settings = await getSettings()
  const work = (await Promise.all([
    unanswered(settings.answerMinutes), waitingForYes(settings.remindHours, settings.escalateHours), withoutRider(), repeated(), delivered(settings.claimHours), plans.overdue(), repeating(),
  ])).flat()
  let failed = 0
  for (const run of work) {
    try {
      await run()
    } catch (error) {
      failed++
      logger.warn({ error: (error as Error).message }, 'Laundry sweep: one change was not made')
    }
  }
  return { done: work.length - failed, failed }
}
