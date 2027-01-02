import type { z } from 'zod'
import type {
  answerQuoteSchema,
  askQuoteSchema,
  BookRental,
  RentalBill,
  RentalDto,
  RentalPackage,
  RentalQuoteDto,
  RentalState,
  RentalStep,
  RentalStoreDto,
  RentalVehicleDto,
} from '@contracts/mobility'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import type { Point } from '@/core/location/geo'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Prisma, TaxiRental, TaxiRentalQuote, TaxiRentalStore, TaxiRentalVehicle } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { advanceFor, bookedPrice, cancelRefund, rentalBill, rentalFlow as flow, returnTime } from './rental'

const module = 'mobility'
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** An advance that is not paid by then frees the vehicle for others. */
const PAY_WITHIN = 30 * MINUTE

const parts = { order: true, vehicle: true, store: true } satisfies Prisma.TaxiRentalInclude
type Row = Prisma.TaxiRentalGetPayload<{ include: typeof parts }>

const storeDto = ({ id, name, address, phone, latitude, longitude, isActive }: TaxiRentalStore): RentalStoreDto => ({
  id, name, address, phone, latitude, longitude, isActive,
})
const vehicleDto = (row: TaxiRentalVehicle): RentalVehicleDto => ({
  ...row, packages: row.packages as RentalPackage[],
})

/** To pay now: the advance before the handover, the rest after the return. */
function dueOf(rental: TaxiRental, status: string) {
  if (status === 'pending' || status === 'confirmed') return Math.max(0, rental.advancePaise - rental.paidPaise)
  if (status === 'completed') return Math.max(0, (rental.bill as RentalBill).totalPaise - rental.paidPaise)
  return 0
}

/** Where the phone of a customer was. Only the last place is kept, and only for a short time. */
const PLACE_SECONDS = 15 * 60
const placeKey = (id: string) => `taxi:rental-place:${id}`
export async function sharePlace(customerId: string, id: string, { latitude, longitude }: Point) {
  const { order } = await find(id, customerId)
  if (order.status !== 'handed_over' && order.status !== 'end_requested') {
    throw ApiError.conflict('Your place is needed only while you have the vehicle.', 'NOT_HANDED_OVER')
  }
  await redis.set(placeKey(id), JSON.stringify({ latitude, longitude, at: new Date().toISOString() }), 'EX', PLACE_SECONDS)
}
async function placeOf({ orderId, order }: Row) {
  if (order.status !== 'handed_over' && order.status !== 'end_requested') return null
  const saved = await redis.get(placeKey(orderId)).catch(() => null)
  return saved ? (JSON.parse(saved) as RentalDto['location']) : null
}

async function toDtos(rows: Row[], isStaff = false): Promise<RentalDto[]> {
  const people = await db.account.findMany({ where: { id: { in: rows.map((row) => row.order.customerId) } } })
  const personById = new Map(people.map((person) => [person.id, person]))
  const places = await Promise.all(rows.map((row) => (isStaff ? placeOf(row) : null)))
  return rows.map((row, index) => {
    const status = row.order.status as RentalState
    const person = personById.get(row.order.customerId)
    const canCancel = status === 'pending' || status === 'confirmed'
    return {
      id: row.orderId,
      status,
      vehicle: row.vehicle.name,
      imageUrl: row.vehicle.imageUrl,
      store: storeDto(row.store),
      package: row.package as RentalPackage,
      pickupAt: row.pickupAt.toISOString(),
      returnAt: row.returnAt.toISOString(),
      advancePaise: row.advancePaise,
      paidPaise: row.paidPaise,
      duePaise: dueOf(row, status),
      refundPaise: row.refundPaise,
      cancelRefundPaise: canCancel ? cancelRefund(row.paidPaise, row.pickupAt, row.vehicle, new Date()) : null,
      registrationNumber: row.registrationNumber,
      meterStart: row.meterStart,
      meterEnd: row.meterEnd,
      bill: row.bill as RentalBill | null,
      estimatePaise: Number(row.order.totalPaise),
      location: places[index] ?? null,
      cancelReason: row.cancelReason,
      customer: { name: person?.name ?? '', phone: person?.phone ?? '' },
      createdAt: row.createdAt.toISOString(),
    }
  })
}

async function find(id: string, customerId?: string) {
  const row = await db.taxiRental.findFirst({ where: { orderId: id, ...(customerId ? { order: { customerId } } : {}) }, include: parts })
  if (!row) throw ApiError.notFound('Rental')
  return row
}
export const getRental = async (id: string, customerId?: string) => (await toDtos([await find(id, customerId)], !customerId))[0]!

export const listRentals = async (customerId?: string, status?: RentalState) =>
  toDtos(
    await db.taxiRental.findMany({
      where: { order: { ...(customerId ? { customerId } : {}), ...(status ? { status } : {}) } },
      include: parts, orderBy: { createdAt: 'desc' }, take: 200,
    }),
    !customerId
  )

export async function rentalChoices() {
  const [stores, vehicles] = await Promise.all([
    db.taxiRentalStore.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    db.taxiRentalVehicle.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
  ])
  return { stores: stores.map(storeDto), vehicles: vehicles.map(vehicleDto) }
}

/* ---------- Customer ---------- */

export async function bookRental(customerId: string, input: BookRental, idempotencyKey: string) {
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return getRental(earlier.id, customerId)

  const [vehicle, store] = await Promise.all([
    db.taxiRentalVehicle.findFirst({ where: { id: input.vehicleId, isActive: true, storeIds: { has: input.storeId } } }),
    db.taxiRentalStore.findFirst({ where: { id: input.storeId, isActive: true } }),
  ])
  if (!vehicle || !store) throw ApiError.conflict('This vehicle is not available at this store.', 'VEHICLE_NOT_AVAILABLE')
  const chosen = (vehicle.packages as RentalPackage[]).find(({ id }) => id === input.packageId)
  if (!chosen) throw ApiError.validation({ packageId: 'Choose a package.' })
  const pickupAt = new Date(input.pickupAt)
  const ahead = pickupAt.getTime() - Date.now()
  if (ahead < 30 * MINUTE) throw ApiError.validation({ pickupAt: 'Choose a time at least 30 minutes from now.' })
  if (ahead > 90 * DAY) throw ApiError.validation({ pickupAt: 'You can book up to 90 days ahead.' })
  const packageEnd = returnTime(pickupAt, chosen)
  const wanted = input.returnAt ? new Date(input.returnAt) : packageEnd
  // Coming back early costs the same, so the vehicle is kept free for the whole package.
  const returnAt = wanted > packageEnd ? wanted : packageEnd
  if (returnAt > packageEnd && !chosen.extraHourPaise) throw ApiError.validation({ returnAt: 'Choose a longer package for this return time.' })
  if (returnAt.getTime() - pickupAt.getTime() > 30 * DAY) throw ApiError.validation({ returnAt: 'You can keep a vehicle for up to 30 days.' })
  const totalPaise = bookedPrice(chosen, pickupAt, returnAt)
  if (totalPaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  }

  const order = await createOrder({
    module, flow, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      // One booking of a vehicle at a time, so the last one is not given to two people.
      await tx.$queryRaw`SELECT id FROM taxi_rental_vehicles WHERE id = ${vehicle.id}::uuid FOR UPDATE`
      const taken = await tx.taxiRental.count({
        where: {
          vehicleId: vehicle.id, storeId: store.id,
          OR: [
            { pickupAt: { lt: returnAt }, returnAt: { gt: pickupAt }, order: { status: { in: ['pending', 'confirmed', 'handed_over', 'end_requested'] } } },
            // Not brought back yet although its time is over.
            { returnAt: { lte: pickupAt, lt: new Date() }, order: { status: { in: ['handed_over', 'end_requested'] } } },
          ],
        },
      })
      if (taken >= vehicle.unitsPerStore) throw ApiError.conflict('This vehicle is taken at that time.', 'NOT_FREE')
      await tx.taxiRental.create({
        data: {
          orderId: id, vehicleId: vehicle.id, storeId: store.id, package: chosen, pickupAt, returnAt,
          advancePaise: advanceFor(chosen, vehicle.advanceBps),
        },
      })
    },
  })
  return getRental(order.id, customerId)
}

export async function endRental(customerId: string, id: string) {
  await find(id, customerId)
  await changeOrderStatus({ module, flow, id, to: 'end_requested', actorId: customerId })
  return getRental(id, customerId)
}

/** `by` is null when nobody paid the advance in time. */
async function cancel(id: string, by: { id: string; isStaff: boolean } | null, reason: string) {
  await changeOrderStatus({
    module, flow, id, to: 'cancelled', reason, ...(by ? { actorId: by.id } : {}),
    alsoSave: async (tx, { customerId, status }) => {
      const rental = await lock(tx, id)
      // The advance was paid, or the store confirmed, since the worker listed this booking.
      if (!by && (status !== 'pending' || rental.paidPaise > 0)) throw ApiError.conflict('This rental was just updated.', 'ORDER_CHANGED')
      const refundPaise = by && !by.isStaff ? cancelRefund(rental.paidPaise, rental.pickupAt, rental.vehicle, new Date()) : rental.paidPaise
      await tx.taxiRental.update({ where: { orderId: id }, data: { refundPaise, cancelReason: reason } })
      await postEntry(tx, { accountId: customerId, amountPaise: refundPaise, kind: 'refund', reference: `rental-refund:${id}` })
    },
  })
}
export async function cancelRental(customerId: string, id: string, reason: string) {
  await find(id, customerId)
  await cancel(id, { id: customerId, isStaff: false }, reason)
  return getRental(id, customerId)
}

/* ---------- Payments ---------- */

/** A payment and a cancellation at the same moment wait for each other. */
async function lock(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT order_id FROM taxi_rentals WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.taxiRental.findUniqueOrThrow({ where: { orderId: id }, include: parts })
}
export const isRental = async (tx: Prisma.TransactionClient, id: string) => (await tx.taxiRental.count({ where: { orderId: id } })) > 0

export async function rentalDue(tx: Prisma.TransactionClient, id: string) {
  const rental = await tx.taxiRental.findUniqueOrThrow({ where: { orderId: id }, include: parts })
  const due = dueOf(rental, rental.order.status)
  if (!due) throw ApiError.conflict('There is nothing to pay for this rental.', 'NOTHING_TO_PAY')
  return due
}
export async function onRentalPaid(tx: Prisma.TransactionClient, id: string, amountPaise: number) {
  const rental = await lock(tx, id)
  if (dueOf(rental, rental.order.status) !== amountPaise) return false
  await tx.taxiRental.update({ where: { orderId: id }, data: { paidPaise: { increment: amountPaise } } })
  return true
}

/* ---------- Store and admin ---------- */

/** The customer paid at the store. */
export async function takeRentalCash(staffId: string, id: string) {
  const amountPaise = await db.$transaction(async (tx) => {
    const due = await rentalDue(tx, id)
    if (!(await onRentalPaid(tx, id, due))) throw ApiError.conflict('This rental was just updated. Please refresh.', 'ORDER_CHANGED')
    return due
  })
  await recordAudit(staffId, 'mobility.rental.cash', 'order', id, { amountPaise })
  return getRental(id)
}

export async function rentalStep(staffId: string, id: string, step: RentalStep) {
  if (step.to === 'cancelled') {
    await cancel(id, { id: staffId, isStaff: true }, step.reason)
  } else {
    await changeOrderStatus({
      module, flow, id, to: step.to, actorId: staffId,
      alsoSave: async (tx) => {
        const rental = await lock(tx, id)
        const save = (data: Prisma.TaxiRentalUpdateInput) => tx.taxiRental.update({ where: { orderId: id }, data })
        if (step.to === 'handed_over') {
          if (rental.paidPaise < rental.advancePaise) throw ApiError.conflict('The advance is not paid yet.', 'ADVANCE_NOT_PAID')
          await save({ handedOverAt: new Date(), registrationNumber: step.registrationNumber, meterStart: step.meterStart })
        }
        if (step.to === 'completed') {
          const { meterStart, handedOverAt } = rental
          if (meterStart === null || !handedOverAt) throw ApiError.conflict('This vehicle was not handed over.', 'NOT_HANDED_OVER')
          if (step.meterEnd < meterStart) throw ApiError.validation({ meterEnd: `The meter was at ${meterStart} km.` })
          const returnedAt = new Date()
          const bill = rentalBill(rental.package as RentalPackage, { handedOverAt, returnedAt, meterStart, meterEnd: step.meterEnd })
          await save({ returnedAt, meterEnd: step.meterEnd, bill })
          await tx.order.update({ where: { id }, data: { totalPaise: bill.totalPaise } })
        }
      },
    })
  }
  await recordAudit(staffId, `mobility.rental.${step.to}`, 'order', id)
  return getRental(id)
}

/** Runs in the worker. A booking without its advance does not block the vehicle for long. */
export async function releaseUnpaidRentals() {
  const rows = await db.taxiRental.findMany({
    where: { order: { status: 'pending' }, advancePaise: { gt: 0 }, paidPaise: 0, createdAt: { lte: new Date(Date.now() - PAY_WITHIN) } },
    select: { orderId: true },
    take: 100,
  })
  for (const { orderId } of rows) {
    await cancel(orderId, null, 'The advance was not paid in time.').catch((error: unknown) => {
      if (!(error instanceof ApiError)) throw error
    })
  }
}

/* ---------- A price for something else ---------- */

async function quoteDtos(rows: TaxiRentalQuote[]): Promise<RentalQuoteDto[]> {
  const people = await db.account.findMany({ where: { id: { in: rows.map((row) => row.accountId) } } })
  const personById = new Map(people.map(({ id, name, phone }) => [id, { name, phone }]))
  return rows.map((row) => ({
    id: row.id, details: row.details, pickupAt: row.pickupAt.toISOString(), returnAt: row.returnAt.toISOString(),
    status: row.status as RentalQuoteDto['status'], quotedPaise: row.quotedPaise, note: row.note,
    customer: personById.get(row.accountId) ?? { name: '', phone: '' }, createdAt: row.createdAt.toISOString(),
  }))
}
export const listQuotes = async (accountId?: string) =>
  quoteDtos(await db.taxiRentalQuote.findMany({ where: accountId ? { accountId } : {}, orderBy: { createdAt: 'desc' }, take: 200 }))

export async function askQuote(accountId: string, input: z.infer<typeof askQuoteSchema>) {
  if (input.returnAt <= input.pickupAt) throw ApiError.validation({ returnAt: 'The return must be after the pickup.' })
  if ((await db.taxiRentalQuote.count({ where: { accountId, status: 'pending' } })) >= 3) {
    throw ApiError.conflict('Please wait for an answer to your open requests.', 'TOO_MANY_QUOTES')
  }
  await db.taxiRentalQuote.create({ data: { ...input, accountId } })
  return listQuotes(accountId)
}
export async function answerQuote(staffId: string, id: string, data: z.infer<typeof answerQuoteSchema>) {
  const { count } = await db.taxiRentalQuote.updateMany({ where: { id }, data })
  if (!count) throw ApiError.notFound('Request')
  await recordAudit(staffId, 'mobility.quote.answer', 'taxi_rental_quote', id, data)
  return listQuotes()
}
