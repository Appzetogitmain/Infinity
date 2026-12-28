import { randomInt } from 'node:crypto'
import type { WalkState } from '@contracts/pet-care'
import { db } from '@/config/database'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { stepNotice } from './notices'
import { nextWalkStates, walkFlow as flow, type Actor } from './pet-care.flow'
import { tripBill, tripDtos, tripParts, tripStatus, type TripRow, type Viewer } from './transport.view'

/** Reading trips, and the only ways to change one. The rest of transport is built on these. */

export const module = 'pet-care'
export type Tx = Prisma.TransactionClient

export const newCode = () => String(randomInt(10_000)).padStart(4, '0')
export const conflict = (message = 'This cannot be done now.', code = 'INVALID_TRANSITION') => ApiError.conflict(message, code)
/** Someone else did it at this very moment. */
export const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}
/** Telling phones is extra. It never fails or delays the trip. */
export const quietly = (work: Promise<unknown>) => void work.catch(() => undefined)

/* ---------- Finding one ---------- */

type Whose = { customerId: string } | { providerId: string } | { nextProviderId: string } | null
export async function find(id: string, whose: Whose) {
  const where = !whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : whose
  const row = await db.petTrip.findFirst({ where: { orderId: id, ...where }, include: tripParts })
  if (!row) throw ApiError.notFound('Trip')
  return row
}
const one = async (row: TripRow, viewer: Viewer) => (await tripDtos([row], viewer))[0]!
export const getTrip = async (customerId: string, id: string) => one(await find(id, { customerId }), 'customer')
export const getForAdmin = async (id: string) => one(await find(id, null), 'admin')
/** The own trips, and the one the partner was asked to take over. */
const ownOrNext = (providerId: string): Prisma.PetTripWhereInput => ({ OR: [{ providerId }, { nextProviderId: providerId }] })
export async function getForPartner(providerId: string, id: string) {
  const row = await db.petTrip.findFirst({ where: { orderId: id, ...ownOrNext(providerId) }, include: tripParts })
  if (!row) throw ApiError.notFound('Trip')
  return one(row, { providerId })
}

const newest = { include: tripParts, orderBy: { createdAt: 'desc' } } as const
export const listTrips = async (customerId: string) => tripDtos(await db.petTrip.findMany({ where: { order: { customerId } }, ...newest, take: 100 }), 'customer')
export const listForPartner = async (providerId: string) => tripDtos(await db.petTrip.findMany({ where: ownOrNext(providerId), ...newest, take: 100 }), { providerId })
export const listForAdmin = async (status?: WalkState) => tripDtos(await db.petTrip.findMany({ where: status ? { order: { status } } : {}, ...newest, take: 300 }), 'admin')

/* ---------- Changing the status ---------- */

export async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_trips WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petTrip.findUniqueOrThrow({ where: { orderId: id }, include: tripParts })
}
export type Data = Prisma.PetTripUncheckedUpdateInput
/** `holder`: the partner who does it. The trip may have gone to someone else at this moment. */
type Move = { id: string; to: WalkState; actor: Actor; actorId?: string; reason?: string; holder?: string; save?: (tx: Tx, row: TripRow, from: WalkState) => Promise<Data> }
export async function move({ id, to, actor, actorId, reason, holder, save }: Move) {
  const notice = stepNotice('trip', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      const from = before.status as WalkState
      if (!nextWalkStates(actor, from).includes(to)) throw conflict()
      // Money can go back. Paying from the wallet locks the account first, so it is done in the same order here.
      if (to === 'cancelled' || to === 'unfilled') await lockWallet(tx, before.customerId)
      const row = await lock(tx, id)
      if (holder && row.providerId !== holder) throw conflict('This trip went to another driver.', 'CHANGED')
      const data = (await save?.(tx, row, from)) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      const { duePaise, paymentStatus } = tripBill({ ...row, ...data } as TripRow, to)
      await tx.petTrip.update({ where: { orderId: id }, data: { ...data, paymentStatus } })
      notice.saved(before, { at: row.startsAt, isDue: duePaise > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
}
/** Changes the trip while its status stays as it is. */
export const change = (id: string, save: (tx: Tx, row: TripRow, status: WalkState) => Promise<Data>) =>
  db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const status = tripStatus(row)
    const data = await save(tx, row, status)
    await tx.petTrip.update({ where: { orderId: id }, data: { ...data, paymentStatus: tripBill({ ...row, ...data } as TripRow, status).paymentStatus } })
  })
