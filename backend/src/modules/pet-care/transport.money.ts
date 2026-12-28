import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { lockWallet } from '@/core/payments/wallet'
import { ApiError } from '@/utils/ApiError'
import { plusMinutes } from './days'
import { heldOf } from './money'
import { payableWalk } from './pet-care.flow'
import { getSettings } from './settings.service'
import { cashOwed, tripEarned } from './transport.rules'
import { tripBill, tripParts, tripStatus, type TripRow } from './transport.view'
import { conflict, find, getForPartner, ignoreConflict, lock, move, type Tx } from './transport.store'

/** The money and the time limits of trips. */

/* ---------- Money ---------- */

export const isTrip = async (tx: Tx, id: string) => (await tx.petTrip.count({ where: { orderId: id } })) > 0
const dueNow = (row: TripRow) => (payableWalk.includes(tripStatus(row)) ? tripBill(row, tripStatus(row)).duePaise : 0)
const nothingToPay = () => conflict('There is nothing to pay for this trip now.', 'NOTHING_TO_PAY')
export async function tripDue(tx: Tx, id: string) {
  const due = dueNow(await tx.petTrip.findUniqueOrThrow({ where: { orderId: id }, include: tripParts }))
  if (!due) throw nothingToPay()
  return due
}
async function savePaid(tx: Tx, row: TripRow, amountPaise: number, column: 'paidOnlinePaise' | 'paidCashPaise') {
  const paid = { [column]: row[column] + amountPaise }
  await tx.petTrip.update({ where: { orderId: row.orderId }, data: { ...paid, paymentStatus: tripBill({ ...row, ...paid }, tripStatus(row)).paymentStatus } })
}
/** False when the bill changed meanwhile, such as by waiting: the money then goes to the balance of the customer. */
export async function onTripPaid(tx: Tx, id: string, amountPaise: number) {
  // Money that is not used is booked on the account afterwards, so the account is locked first here too.
  await lockWallet(tx, (await tx.order.findUniqueOrThrow({ where: { id } })).customerId)
  const row = await lock(tx, id)
  if (dueNow(row) !== amountPaise) return false
  await savePaid(tx, row, amountPaise, 'paidOnlinePaise')
  return true
}
export async function takeCash(actorId: string, providerId: string, id: string, amountPaise: number) {
  await find(id, { providerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const due = tripStatus(row) === 'assigned' || row.providerId !== providerId ? 0 : dueNow(row)
    if (!due) throw nothingToPay()
    if (due !== amountPaise) throw ApiError.validation({ amountPaise: `Exactly ₹${(due / 100).toFixed(2)} is still to pay.` })
    await savePaid(tx, row, amountPaise, 'paidCashPaise')
  })
  await recordAudit(actorId, 'pet-care.trip.cash', 'order', id, { amountPaise })
  return getForPartner(providerId, id)
}

const over = { order: { status: { in: ['returned', 'cancelled'] } } }
export async function earned(client: Tx, providerId?: string) {
  const [trips, handovers] = await Promise.all([
    client.petTrip.findMany({ where: { ...over, ...(providerId ? { providerId } : {}) }, include: { handovers: true } }),
    client.petTripHandover.findMany({ where: { cashPaise: { gt: 0 }, ...(providerId ? { fromProviderId: providerId } : {}) }, include: { trip: { include: { order: true } } } }),
  ])
  return [...trips.map(tripEarned), ...handovers.filter(({ trip }) => trip.order.status === 'returned').map(({ fromProviderId, cashPaise }) => cashOwed(fromProviderId, cashPaise))]
}

/* ---------- Time limits ---------- */

/** Runs in the worker. Nobody took the trip: it ends, and money from an earlier driver's time goes back. */
async function closeUnfilled() {
  const late = await db.petTrip.findMany({ where: { searchUntil: { lte: new Date() }, order: { status: 'requested' } }, select: { orderId: true }, take: 100 })
  const reason = 'No driver with a vehicle for pets was free at that time.'
  for (const { orderId } of late) {
    await move({
      id: orderId, to: 'unfilled', actor: 'system', reason,
      save: async (_tx, row) => {
        // Taken and given back at this very moment: it has more time now.
        if (row.searchUntil > new Date()) throw conflict()
        return { cancelReason: reason, refundPaise: heldOf(row) }
      },
    }).catch(ignoreConflict)
  }
}
/** The routes are private, so they are deleted some days later. The length of the trip stays. */
async function deleteOldRoutes() {
  const { keepRouteDays } = await getSettings()
  await db.petTripPoint.deleteMany({ where: { at: { lt: plusMinutes(new Date(), -keepRouteDays * 1440) } } })
}
export async function keepTripLimits() {
  await closeUnfilled()
  await deleteOldRoutes()
}
