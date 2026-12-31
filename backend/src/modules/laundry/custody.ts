import type { Holder, Leg } from '@contracts/laundry/states'
import type { Address } from '@contracts/addresses'
import type { DeliveryPay } from '@contracts/captain-pay'
import { db } from '@/config/database'
import { metersBetween } from '@/core/location/geo'
import type { LaundryOrder } from '@/generated/prisma/client'
import { postDelivery } from '@/core/payments/captain-wallet'
import { journeyPay, type OwnPay } from './rules'
import { getSettings } from './settings.service'
import { newCode, refuse, type Tx } from './store'

/** Who has which bag, and the journeys between them. A bag changes hands only here. */

type Handover = {
  orderId: string
  taskId?: string | null
  from: Holder
  fromId?: string | null
  to: Holder
  toId?: string | null
  bagCodes: string[]
  proof: 'code' | 'scan' | 'counter' | 'support'
  photo?: string
  note?: string
  /** The same handover sent again after a lost answer is saved once. */
  operation: string
}

export const wasDone = async (operation: string) => (await db.laundryHandover.count({ where: { operation } })) > 0

/** Refuses when a bag is not with the person who gives it, so nobody can hand over what they do not have. */
export async function handOver(tx: Tx, { from, fromId = null, to, toId = null, bagCodes, taskId = null, ...rest }: Handover) {
  const bags = await tx.laundryBag.findMany({ where: { orderId: rest.orderId, code: { in: bagCodes } } })
  if (bags.length !== new Set(bagCodes).size) throw refuse('One of these bags does not belong to this order. Stop and check the label.', 'UNKNOWN_BAG')
  const wrong = bags.find((bag) => bag.holder !== from || (from === 'rider' && fromId !== null && bag.holderId !== fromId))
  if (wrong) throw refuse(`Bag ${wrong.code} is with ${wrong.holder === 'shop' ? 'the shop' : `the ${wrong.holder}`} now. Refresh and check again.`, 'WRONG_HOLDER')
  await tx.laundryBag.updateMany({ where: { orderId: rest.orderId, code: { in: bagCodes } }, data: { holder: to, holderId: toId, isMissing: false } })
  await tx.laundryHandover.create({ data: { ...rest, taskId, fromHolder: from, fromId, toHolder: to, toId, bagCodes } })
}

/** New labels for bags that have none yet: B01, B02, or R01 for those packed for the return. */
export async function addBags(tx: Tx, orderId: string, codes: string[], kind: 'in' | 'out', holder: Holder) {
  if (new Set(codes).size !== codes.length) throw refuse('Two bags have the same label.', 'SAME_LABEL')
  if (await tx.laundryBag.count({ where: { orderId, code: { in: codes } } })) throw refuse('One of these labels is used already in this order.', 'SAME_LABEL')
  await tx.laundryBag.createMany({ data: codes.map((code) => ({ orderId, code, kind, holder })) })
}
export const labels = (letter: 'B' | 'R', count: number, from = 0) => Array.from({ length: count }, (_, i) => `${letter}${String(from + i + 1).padStart(2, '0')}`)

/** How far a journey is, and what a captain gets for it. */
export function routeOf(shop: { latitude: number; longitude: number }, address: Address | null, by: string, own: OwnPay, shared: DeliveryPay | null) {
  const distanceKm = address ? Math.round(metersBetween(shop, address.location) / 100) / 10 : 0
  return { distanceKm, payPaise: by === 'infinity' ? journeyPay(own, shared, distanceKm) : 0 }
}

type ForTask = Pick<LaundryOrder, 'orderId' | 'shopId' | 'pickupBy' | 'returnBy' | 'pickupAddress' | 'returnAddress'>
/**
 * Opens a journey. A second attempt is a new row, so the first one stays as it was. `shared` is the pay rule of every
 * service: it is read before the transaction, which must not wait for a second connection.
 */
export async function openTask(tx: Tx, shared: DeliveryPay | null, order: ForTask, leg: Leg, windowAt: Date, bagCodes: string[] = [], staffId: string | null = null) {
  const [shop, attempts, settings] = await Promise.all([
    tx.laundryShop.findUniqueOrThrow({ where: { id: order.shopId }, select: { latitude: true, longitude: true } }), tx.laundryTask.count({ where: { orderId: order.orderId, leg } }), getSettings(tx),
  ])
  const by = leg === 'pickup' ? order.pickupBy : order.returnBy
  const address = (leg === 'pickup' ? order.pickupAddress : order.returnAddress) as Address | null
  const isGiven = staffId !== null || by === 'counter'
  return tx.laundryTask.create({
    data: { orderId: order.orderId, leg, attempt: attempts + 1, by, staffId, code: newCode(), windowAt, bagCodes, ...routeOf(shop, address, by, settings, shared), status: isGiven ? 'assigned' : 'open', assignedAt: isGiven ? new Date() : null },
  })
}

/**
 * A captain finished a journey: the pay is theirs and the cash they took is ours, in the one wallet they have for every job.
 * An order has two journeys, so each is booked under its own id. Call it in the change that ends the journey.
 */
export async function bookJourney(tx: Tx, taskId: string) {
  const { driverId, status, payPaise, cashPaise } = await tx.laundryTask.findUniqueOrThrow({ where: { id: taskId } })
  if (driverId && status === 'done') await postDelivery(tx, { driverId, orderId: taskId, payPaise, cashPaise })
}
