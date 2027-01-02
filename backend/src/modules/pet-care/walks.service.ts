import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import type { Address } from '@contracts/addresses'
import type { LiveWalk, RequestWalk, WalkDto, WalkState } from '@contracts/pet-care'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import type { addWalkEventSchema, receivePetSchema, returnPetSchema, WalkOffer, WalkPoints } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround, metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, EARLY_MINUTES, isTooEarly, plusMinutes, today } from './days'
import { cancelRefund, heldOf, refundWithoutService, walkTotal } from './money'
import { stepNotice } from './notices'
import { isLive, nextWalkStates, payableWalk, walkFlow as flow, type Actor } from './pet-care.flow'
import { visible } from './providers.service'
import { closeWalk, tellWalk } from './push'
import { getSettings } from './settings.service'
import { isLost, mayJoin, offered, walkedMeters } from './walks.rules'
import { dogCard, eventDto, feeOf, walkBill, walkDtos, walkerDtos, walkParts, walkStatus, type WalkRow } from './walks.view'

const module = 'pet-care'
/** A walker needs at least this long to come. */
const LEAD_MINUTES = 15
/** After so many wrong codes the owner gets a new one, so nobody can try them all. */
const CODE_TRIES = 5
const MAX_ROUTE = 600
/** Walkers who are asked at the same time. */
const MAX_ASKED = 25
type Tx = Prisma.TransactionClient

const newCode = () => String(randomInt(10_000)).padStart(4, '0')

/* ---------- Finding one ---------- */

async function find(id: string, whose: { customerId: string } | { providerId: string } | null) {
  const where = !whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId }
  const row = await db.petWalk.findFirst({ where: { orderId: id, ...where }, include: walkParts })
  if (!row) throw ApiError.notFound('Walk')
  return row
}
export const getWalk = async (customerId: string, id: string) => (await walkDtos([await find(id, { customerId })], true))[0]!
export const getForWalker = async (providerId: string, id: string) => (await walkerDtos([await find(id, { providerId })]))[0]!
const getForAdmin = async (id: string) => (await walkDtos([await find(id, null)], false))[0]!

export const listWalks = async (customerId: string) =>
  walkDtos(await db.petWalk.findMany({ where: { order: { customerId } }, include: walkParts, orderBy: { startsAt: 'desc' }, take: 200 }), true)
/** The walks this walker took, the newest first. */
export const listForWalker = async (providerId: string) =>
  walkerDtos(await db.petWalk.findMany({ where: { providerId }, include: walkParts, orderBy: { startsAt: 'desc' }, take: 200 }))
export const listForAdmin = async (status?: WalkState) =>
  walkDtos(await db.petWalk.findMany({ where: status ? { order: { status } } : {}, include: walkParts, orderBy: { createdAt: 'desc' }, take: 500 }), false)

/* ---------- Asking for a walk ---------- */

export const prices = async () => offered(await getSettings())

export async function request(customer: Account, input: RequestWalk, idempotencyKey: string): Promise<WalkDto> {
  const customerId = customer.id
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return getWalk(customerId, earlier.id)

  const settings = await getSettings()
  const price = offered(settings).find(({ minutes }) => minutes === input.minutes)
  if (!price) throw ApiError.validation({ minutes: 'This walk is not offered right now.' })
  const dogs = await db.petProfile.findMany({ where: { id: { in: input.petIds }, ownerId: customerId, isArchived: false } })
  if (dogs.length !== input.petIds.length) throw ApiError.notFound('Pet')
  if (dogs.some(({ species }) => species !== 'dog')) throw ApiError.validation({ petIds: 'Only dogs are walked.' })
  const totalPaise = walkTotal(price, dogs.length)
  if (totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const startsAt = new Date(input.startsAt)
  const now = new Date()
  if (startsAt < plusMinutes(now, LEAD_MINUTES)) throw ApiError.validation({ startsAt: `Choose a time at least ${LEAD_MINUTES} minutes from now.` })
  if (today(startsAt) > addDays(today(), settings.bookAheadDays)) throw ApiError.validation({ startsAt: `You can ask up to ${settings.bookAheadDays} days ahead.` })

  const { address } = input
  const order = await createOrder({
    module, flow, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await mustBeFree(tx, dogs, startsAt, input.minutes)
      await tx.petWalk.create({
        data: {
          orderId: id, customerName: customer.name, customerPhone: customer.phone, minutes: input.minutes, startsAt, address, ...address.location,
          handlingNote: input.handlingNote, allowsGroup: input.allowsGroup, searchUntil: searchEnd(settings.walkSearchMinutes, startsAt),
          startCode: newCode(), returnCode: newCode(), visitFeePaise: price.visitFeePaise,
        },
      })
      await tx.petWalkPet.createMany({ data: dogs.map(({ id: petId }) => ({ orderId: id, petId })) })
    },
  })
  void askWalkers(order.id)
  return getWalk(customerId, order.id)
}
/** A dog is on one walk at a time. Walks differ in length, so the end of each is worked out here. */
async function mustBeFree(tx: Tx, dogs: { id: string; name: string }[], from: Date, minutes: number) {
  for (const { id } of [...dogs].sort((a, b) => a.id.localeCompare(b.id))) await tx.$queryRaw`SELECT id FROM pet_profiles WHERE id = ${id}::uuid FOR UPDATE`
  const until = plusMinutes(from, minutes)
  const others = await tx.petWalkPet.findMany({
    where: { petId: { in: dogs.map(({ id }) => id) }, walk: { startsAt: { lt: until, gt: plusMinutes(from, -24 * 60) } } },
    include: { walk: { include: { order: true } } },
  })
  const other = others.find(({ walk }) => ['requested', 'assigned', 'pet_received', 'in_progress'].includes(walk.order.status) && plusMinutes(walk.startsAt, walk.minutes) > from)
  if (!other) return
  const name = dogs.find(({ id }) => id === other.petId)?.name ?? 'This dog'
  throw ApiError.conflict(`${name} already has a walk at this time. Cancel that one first, or choose another time.`, 'PET_BUSY')
}
const searchEnd = (minutes: number, startsAt: Date) => new Date(Math.min(plusMinutes(new Date(), minutes).getTime(), startsAt.getTime()))

/** Walkers who go as far as this place and did not give the walk back. */
async function walkersNear({ latitude, longitude, passedBy }: Pick<WalkRow, 'latitude' | 'longitude' | 'passedBy'>) {
  const place = { latitude, longitude }
  const rows = await db.petProvider.findMany({
    where: { AND: [visible(), { isAccepting: true, works: { has: 'walking' } }, boxAround(place, 100)] }, take: 500,
  })
  return rows
    .map((row) => ({ row, km: metersBetween(row, place) / 1000 }))
    .filter(({ row, km }) => km <= row.homeRadiusKm && !passedBy.includes(row.id))
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_ASKED)
    .map(({ row }) => row)
}
async function askWalkers(id: string) {
  const walk = await db.petWalk.findUnique({ where: { orderId: id } })
  if (walk) await Promise.all((await walkersNear(walk)).map((walker) => tellWalk(id, walker)))
}
async function closeForAll(id: string, except?: string) {
  const walk = await db.petWalk.findUnique({ where: { orderId: id } })
  if (walk) await closeWalk(id, (await walkersNear({ ...walk, passedBy: [] })).map(({ ownerId }) => ownerId).filter((ownerId) => ownerId !== except))
}
/** Telling phones is extra. It never fails or delays the walk. */
const quietly = (work: Promise<unknown>) => void work.catch(() => undefined)

/* ---------- Changing the status ---------- */

async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_walks WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petWalk.findUniqueOrThrow({ where: { orderId: id }, include: walkParts })
}

type Move = { id: string; to: WalkState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: WalkRow) => Promise<Prisma.PetWalkUncheckedUpdateInput> }
async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('walk', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      if (!nextWalkStates(actor, before.status as WalkState).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const row = await lock(tx, id)
      const data = (await save?.(tx, row)) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      const { duePaise, paymentStatus } = walkBill(row, to)
      await tx.petWalk.update({ where: { orderId: id }, data: { ...data, paymentStatus } })
      notice.saved(before, { at: row.startsAt, isDue: duePaise > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
}

async function cancel(id: string, by: 'customer' | 'admin', actorId: string, reason: string, keepFee = false) {
  const { freeCancelHours } = await getSettings()
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (_tx, row) => ({
      cancelReason: reason,
      refundPaise: cancelRefund({ by, paidPaise: heldOf(row), visitFeePaise: feeOf(row), startsAt: row.startsAt, now: new Date(), freeCancelHours, keepFee }),
    }),
  })
  quietly(closeForAll(id))
}
export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, 'customer', customerId, reason)
  return getWalk(customerId, id)
}
export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, 'admin', staffId, reason, keepFee)
  await recordAudit(staffId, 'pet-care.walk.cancel', 'order', id, { reason, keepFee })
  return getForAdmin(id)
}

/* ---------- The walker ---------- */

/** Walks nobody took yet, near this walker. The address and the phone number come after accepting. */
export async function offersFor(providerId: string): Promise<WalkOffer[]> {
  const walker = await db.petProvider.findFirst({ where: { AND: [{ id: providerId }, visible()] } })
  if (!walker?.isAccepting || !walker.works.includes('walking')) return []
  const rows = await db.petWalk.findMany({
    where: { searchUntil: { gt: new Date() }, order: { status: 'requested' }, ...boxAround(walker, walker.homeRadiusKm) },
    include: walkParts, orderBy: { startsAt: 'asc' }, take: 200,
  })
  return rows
    .map((row) => ({ row, km: metersBetween(walker, row) / 1000 }))
    .filter(({ row, km }) => km <= walker.homeRadiusKm && !row.passedBy.includes(providerId))
    .map(({ row, km }) => {
      const { city, pincode } = row.address as Address
      const totalPaise = Number(row.order.totalPaise)
      return {
        id: row.orderId, pets: row.pets.map(({ pet }) => dogCard(pet)), minutes: row.minutes as WalkOffer['minutes'], startsAt: row.startsAt.toISOString(),
        area: `${city} ${pincode}`, distanceKm: Math.round(km * 10) / 10, handlingNote: row.handlingNote,
        earnPaise: totalPaise - Math.round((totalPaise * walker.commissionBps) / 10_000), searchUntil: row.searchUntil.toISOString(),
      }
    })
}

const joined = (row: WalkRow) => ({ startsAt: row.startsAt, minutes: row.minutes, allowsGroup: row.allowsGroup, dogs: row.pets.length })

export async function accept(actorId: string, providerId: string, id: string) {
  if (!(await offersFor(providerId)).some((offer) => offer.id === id)) throw ApiError.conflict('This walk is no longer free.', 'NOT_FREE')
  await move({
    id, to: 'assigned', actor: 'partner', actorId,
    save: async (tx, row) => {
      // One walk at a time for each walker, so two at the same time are compared with each other.
      await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
      const taken = await tx.petWalk.findMany({
        where: { providerId, order: { status: { in: ['assigned', 'pet_received', 'in_progress', 'incident'] } } }, include: walkParts,
      })
      if (!mayJoin(joined(row), taken.map(joined))) throw ApiError.conflict('You have another walk at that time.', 'NOT_TOGETHER')
      const { commissionBps } = await tx.petProvider.findUniqueOrThrow({ where: { id: providerId } })
      return { providerId, commissionBps }
    },
  })
  quietly(closeForAll(id, actorId))
  return getForWalker(providerId, id)
}

/** The walker cannot come after all. Others are asked again, for as long as there is time. */
export async function giveBack(actorId: string, providerId: string, id: string) {
  await find(id, { providerId })
  const { walkSearchMinutes } = await getSettings()
  await move({
    id, to: 'requested', actor: 'partner', actorId,
    save: async (_tx, row) => ({
      providerId: null, commissionBps: 0, passedBy: [...row.passedBy, providerId], searchUntil: searchEnd(walkSearchMinutes, row.startsAt),
      // The one before may have heard it already.
      startCode: newCode(), startCodeAttempts: 0,
    }),
  })
  quietly(askWalkers(id))
}

/** The walker came, and nobody was there. The owner loses the visit fee, as for a late cancel. */
export async function noShow(actorId: string, providerId: string, id: string) {
  const { startsAt } = await find(id, { providerId })
  if (startsAt > new Date()) throw ApiError.conflict('The time of this walk has not come yet.', 'TOO_EARLY')
  const reason = 'The walker came, and nobody was there.'
  await move({
    id, to: 'cancelled', actor: 'partner', actorId, reason,
    save: async (_tx, row) => ({ cancelReason: reason, refundPaise: refundWithoutService(heldOf(row), feeOf(row)) }),
  })
  return getForWalker(providerId, id)
}

const codes = { start: ['startCode', 'startCodeAttempts'], return: ['returnCode', 'returnCodeAttempts'] } as const
/** Checks what the owner read to the walker. A wrong one is counted, also when the rest is refused. */
async function checkCode(row: WalkRow, which: keyof typeof codes, given: string) {
  const [code, attempts] = codes[which]
  const wrong = await db.$transaction(async (tx) => {
    const now = await lock(tx, row.orderId)
    if (now[code] === given) return ''
    const isNew = now[attempts] + 1 >= CODE_TRIES
    await tx.petWalk.update({ where: { orderId: row.orderId }, data: isNew ? { [code]: newCode(), [attempts]: 0 } : { [attempts]: { increment: 1 } } })
    return isNew ? 'Too many wrong codes. The owner now sees a new one.' : 'This code is wrong. Ask the owner to read it again.'
  })
  if (wrong) throw ApiError.validation({ code: wrong })
}

const mustBe = (row: WalkRow, ...allowed: WalkState[]) => {
  if (!allowed.includes(walkStatus(row))) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
}

export async function receive(actorId: string, providerId: string, id: string, { code, photo }: z.infer<typeof receivePetSchema>) {
  const row = await find(id, { providerId })
  mustBe(row, 'assigned')
  if (isTooEarly(row.startsAt)) throw ApiError.conflict(`You can start from ${EARLY_MINUTES} minutes before the agreed time.`, 'TOO_EARLY')
  await checkCode(row, 'start', code)
  await move({ id, to: 'pet_received', actor: 'partner', actorId, save: async () => ({ receivedAt: new Date(), startPhoto: photo }) })
  return getForWalker(providerId, id)
}

/** The tracking starts, and the owner sees the map from now on. */
export async function begin(actorId: string, providerId: string, id: string) {
  await find(id, { providerId })
  await move({ id, to: 'in_progress', actor: 'partner', actorId, save: async (_tx, row) => (row.startedAt ? {} : { startedAt: new Date() }) })
  return getForWalker(providerId, id)
}

export async function addPoints(providerId: string, id: string, { points }: WalkPoints) {
  const row = await find(id, { providerId })
  if (!isLive(walkStatus(row))) throw ApiError.conflict('This walk is not going on.', 'NOT_LIVE')
  const from = row.startedAt!.getTime() - 60_000
  const until = Date.now() + 60_000
  await db.petWalkPoint.createMany({
    data: points
      .map(({ at, location }) => ({ orderId: id, at: new Date(at), latitude: location.latitude, longitude: location.longitude }))
      .filter(({ at }) => at.getTime() >= from && at.getTime() <= until),
    skipDuplicates: true,
  })
}

export async function addEvent(providerId: string, id: string, { id: eventId, kind, note, at }: z.infer<typeof addWalkEventSchema>) {
  const row = await find(id, { providerId })
  if (!isLive(walkStatus(row))) throw ApiError.conflict('This walk is not going on.', 'NOT_LIVE')
  await db.petWalkEvent.createMany({ data: [{ id: eventId, orderId: id, kind, note, at: new Date(at) }], skipDuplicates: true })
}

const pointsOf = (client: Tx, orderId: string) => client.petWalkPoint.findMany({ where: { orderId }, orderBy: { at: 'asc' } })
const ended = async (tx: Tx, id: string) => ({ returnedAt: new Date(), meters: walkedMeters(await pointsOf(tx, id)) })

export async function giveToOwner(actorId: string, providerId: string, id: string, { code, photo, note }: z.infer<typeof returnPetSchema>) {
  const row = await find(id, { providerId })
  mustBe(row, 'in_progress', 'incident')
  await checkCode(row, 'return', code)
  await move({ id, to: 'returned', actor: 'partner', actorId, save: async (tx) => ({ ...(await ended(tx, id)), returnPhoto: photo, returnNote: note }) })
  return getForWalker(providerId, id)
}

/** Something happened on the way. Called with the report to our team. A walk that is not going on keeps its status. */
export async function markIncident(actorId: string, id: string) {
  const row = await find(id, null)
  if (walkStatus(row) === 'in_progress') await move({ id, to: 'incident', actor: 'partner', actorId })
}

/** Our team ends a walk when the owner cannot read the code, such as after an accident. */
export async function endForAdmin(staffId: string, id: string, note: string) {
  // The flow knows no way from "with the walker" to the end, so it passes "on the way".
  if (walkStatus(await find(id, null)) === 'pet_received') await move({ id, to: 'in_progress', actor: 'admin', actorId: staffId, reason: note })
  await move({ id, to: 'returned', actor: 'admin', actorId: staffId, reason: note, save: async (tx) => ({ ...(await ended(tx, id)), returnNote: note }) })
  await recordAudit(staffId, 'pet-care.walk.end', 'order', id, { note })
  return getForAdmin(id)
}

/* ---------- The live map ---------- */

/** Only between the start and the end. At any other time it is an error, so an old place is never sent. */
export async function live(customerId: string, id: string): Promise<LiveWalk> {
  const row = await find(id, { customerId })
  if (!isLive(walkStatus(row))) throw ApiError.conflict('The map is there only during the walk.', 'NOT_LIVE')
  const points = await pointsOf(db, id)
  const last = points.at(-1)
  // A long walk is thinned out for the phone. The newest place is always there.
  const every = Math.ceil(points.length / MAX_ROUTE)
  const route = points.filter((point, i) => i % every === 0 || point === last)
  return {
    location: last ? { latitude: last.latitude, longitude: last.longitude } : null,
    locatedAt: last?.at.toISOString() ?? null,
    isLost: isLost(row.startedAt, last?.at ?? null, new Date()),
    route: route.map(({ latitude, longitude }) => ({ latitude, longitude })),
    events: row.events.map(eventDto),
  }
}

/* ---------- Money ---------- */

const dueNow = (row: WalkRow) => (payableWalk.includes(walkStatus(row)) ? walkBill(row).duePaise : 0)
export async function walkDue(tx: Tx, id: string) {
  const due = dueNow(await tx.petWalk.findUniqueOrThrow({ where: { orderId: id }, include: walkParts }))
  if (!due) throw ApiError.conflict('There is nothing to pay for this walk now.', 'NOTHING_TO_PAY')
  return due
}
async function savePaid(tx: Tx, id: string, amountPaise: number, column: 'paidOnlinePaise' | 'paidCashPaise') {
  await tx.petWalk.update({ where: { orderId: id }, data: { [column]: { increment: amountPaise } } })
  const row = await tx.petWalk.findUniqueOrThrow({ where: { orderId: id }, include: walkParts })
  await tx.petWalk.update({ where: { orderId: id }, data: { paymentStatus: walkBill(row).paymentStatus } })
}
export async function onWalkPaid(tx: Tx, id: string, amountPaise: number) {
  if (dueNow(await lock(tx, id)) !== amountPaise) return false
  await savePaid(tx, id, amountPaise, 'paidOnlinePaise')
  return true
}
export async function takeCash(actorId: string, providerId: string, id: string, amountPaise: number) {
  await find(id, { providerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const due = walkStatus(row) === 'assigned' ? 0 : dueNow(row)
    if (!due) throw ApiError.conflict('There is nothing to pay for this walk now.', 'NOTHING_TO_PAY')
    if (due !== amountPaise) throw ApiError.validation({ amountPaise: `Exactly ₹${(due / 100).toFixed(2)} is still to pay.` })
    await savePaid(tx, id, amountPaise, 'paidCashPaise')
  })
  await recordAudit(actorId, 'pet-care.walk.cash', 'order', id, { amountPaise })
  return getForWalker(providerId, id)
}

/* ---------- Time limits ---------- */

/** Runs in the worker. Nobody took the walk: it ends, and money from an earlier walker's time goes back. */
export async function closeUnfilled() {
  const late = await db.petWalk.findMany({ where: { searchUntil: { lte: new Date() }, order: { status: 'requested' } }, select: { orderId: true }, take: 100 })
  const reason = 'No walker was free at that time.'
  for (const { orderId } of late) {
    await move({ id: orderId, to: 'unfilled', actor: 'system', reason, save: async (_tx, row) => ({ cancelReason: reason, refundPaise: heldOf(row) }) }).catch(
      (error: unknown) => {
        // Taken at this very moment.
        if (!(error instanceof ApiError)) throw error
      }
    )
  }
}

/** The routes are private, so they are deleted some days later. The length of the walk stays. */
export async function deleteOldRoutes() {
  const { keepRouteDays } = await getSettings()
  await db.petWalkPoint.deleteMany({ where: { at: { lt: plusMinutes(new Date(), -keepRouteDays * 24 * 60) } } })
}
