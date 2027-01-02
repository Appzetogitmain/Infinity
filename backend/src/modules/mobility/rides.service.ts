import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import type { BookRide, DriverStep, FareLines, listRidesSchema, RideAlternativeDto, RideDto, RideState } from '@contracts/mobility'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { nearbyDrivers } from '@/core/dispatch/nearby'
import { metersBetween, type Point } from '@/core/location/geo'
import { cityMinutes } from '@/core/location/route'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import { Prisma, type TaxiRide } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { askDrivers, closeCards, startSearch } from './dispatch.service'
import { atOwnPrice, cancellationFee, waitingCharge } from './fare'
import { mobilityFlow as flow } from './mobility.flow'
import { kindOf } from './nearby.service'
import { findPromo, lockPromo } from './promos.service'
import { priceTrip } from './quote.service'
import { rewardReferral } from './referral.service'
import { dropOf, parts, pickupOf, priceOf, ruleOf, toDtos, type Viewer } from './rides.view'
import { getSettings } from './settings.service'
import { assertPaymentChoice } from '@/core/settings/payment-modes'

const module = 'mobility'
const OTP_TRIES = 5
/** A driver can say "I am at the pickup" only this near. The waiting time is charged from then on. */
const ARRIVAL_METERS = 500
const MAX_SCHEDULED = 5
const newOtp = () => String(randomInt(1_000, 10_000))

/** Limits every read and change to the rides of the person asking. */
export type Scope = { viewer: Viewer; where: Prisma.TaxiRideWhereInput; actorId: string }
export const customerScope = (id: string): Scope => ({ viewer: 'customer', where: { order: { customerId: id } }, actorId: id })
export const driverScope = (id: string): Scope => ({ viewer: 'driver', where: { driverId: id }, actorId: id })
export const adminScope = (id: string): Scope => ({ viewer: 'admin', where: {}, actorId: id })

async function find({ where }: Scope, orderId: string) {
  const row = await db.taxiRide.findFirst({ where: { AND: [where, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Ride')
  return row
}
export const get = async (scope: Scope, id: string): Promise<RideDto> =>
  (await toDtos([await find(scope, id)], scope.viewer))[0]!

export async function list({ viewer, where }: Scope, query: z.infer<typeof listRidesSchema>) {
  const { status, service, before, limit } = query
  const rows = await db.taxiRide.findMany({
    where: {
      AND: [
        where,
        status ? { order: { status } } : {},
        service ? { service } : {},
        before ? { createdAt: { lt: new Date(before) } } : {},
      ],
    },
    include: parts,
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return toDtos(rows, viewer)
}

/** A finished ride the customer still has to pay online. */
const unpaid = (customerId: string) =>
  ({ paymentMethod: 'online', paymentStatus: 'pending', order: { customerId, status: 'completed' } }) satisfies Prisma.TaxiRideWhereInput

/** The ride going on now, or the one to pay, for an app that was closed and opened again. */
export async function current({ viewer, actorId }: Scope) {
  const row =
    viewer === 'driver'
      ? await db.taxiRide.findUnique({ where: { liveDriverId: actorId }, include: parts })
      : ((await db.taxiRide.findUnique({ where: { liveCustomerId: actorId }, include: parts })) ??
        (await db.taxiRide.findFirst({ where: unpaid(actorId), include: parts })))
  return row && (await toDtos([row], viewer))[0]!
}

/* ---------- Customer ---------- */

/** The goods and weight, with the names a driver reads. The price comes from our table, never from the app. */
async function goodsOf(parcel: BookRide['parcel']) {
  if (!parcel) throw ApiError.validation({ parcel: 'Add the sender, the receiver and what you send.' })
  const goods = await db.taxiGoodsType.findFirst({ where: { id: parcel.goodsTypeId, isActive: true } })
  if (!goods) throw ApiError.validation({ goodsTypeId: 'Choose what you send.' })
  const slots = goods.weightSlots as { id: string; label: string; pricePaise: number }[]
  const slot = slots.find(({ id }) => id === parcel.weightSlotId)
  if (slots.length && !slot) throw ApiError.validation({ weightSlotId: 'Choose the weight.' })
  return { pricePaise: slot?.pricePaise ?? 0, details: { ...parcel, goods: goods.name, weight: slot?.label ?? '' } }
}

export async function book(customerId: string, input: BookRide, idempotencyKey: string) {
  const scope = customerScope(customerId)
  // A repeated request gets its first ride, even when prices have changed since.
  const earlier = await db.order.findUnique({
    where: { customerId_idempotencyKey: { customerId, idempotencyKey } },
  })
  if (earlier) return get(scope, earlier.id)

  if (await db.taxiRide.findFirst({ where: unpaid(customerId) })) {
    throw ApiError.conflict('Pay for your last ride first.', 'UNPAID_RIDE')
  }

  const goods = input.service === 'parcel' ? await goodsOf(input.parcel) : null
  if (input.parcel?.payer === 'receiver' && input.paymentMethod !== 'cash') {
    throw ApiError.validation({ paymentMethod: 'The receiver pays the driver in cash.' })
  }
  const trip = await priceTrip(input, goods?.pricePaise)
  const priced = trip.vehicles.find(({ vehicle }) => vehicle.id === input.vehicleTypeId)
  if (!priced) throw ApiError.conflict('This vehicle is not available for this trip.', 'VEHICLE_NOT_AVAILABLE')
  const { rule } = priced
  if (input.promoCode && input.offeredFarePaise !== null) {
    throw ApiError.validation({ promoCode: 'Use a promo code or your own price, not both.' })
  }
  const fare =
    input.offeredFarePaise === null ? priced.fare : atOwnPrice(priced.fare, input.offeredFarePaise, (await getSettings()).ownPrice)
  if (!fare) throw ApiError.conflict('This price is not possible now. Please choose again.', 'PRICE_CHANGED')
  if (!rule.paymentMethods.includes(input.paymentMethod)) {
    throw ApiError.validation({ paymentMethod: 'This payment method is not accepted for this vehicle.' })
  }
  await assertPaymentChoice(input.paymentMethod)
  const plan = input.insurancePlanId
    ? await db.taxiInsurancePlan.findFirst({ where: { id: input.insurancePlanId, isActive: true } })
    : null
  if (input.insurancePlanId && !plan) throw ApiError.validation({ insurancePlanId: 'This cover is not available.' })
  // Like in the quote, the weight of a parcel gets no discount.
  const promoFare = { zoneId: trip.zoneId, vehicleTypeId: input.vehicleTypeId, farePaise: fare.totalPaise - fare.goodsPaise }
  const promo = input.promoCode ? await findPromo(customerId, input.promoCode) : null
  const discountPaise = promo?.discountFor(promoFare) ?? 0
  if (promo && !discountPaise) throw ApiError.validation({ promoCode: 'This code is not valid for this trip.' })
  const insurancePaise = plan?.pricePaise ?? 0
  const totalPaise = fare.totalPaise + insurancePaise - discountPaise
  if (totalPaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  }
  const isLater = input.scheduledFor !== null
  if (isLater) {
    const waiting = await db.taxiRide.count({ where: { order: { customerId, status: 'scheduled' } } })
    if (waiting >= MAX_SCHEDULED) {
      throw ApiError.conflict(`You can have ${MAX_SCHEDULED} rides booked for later.`, 'TOO_MANY_SCHEDULED')
    }
  }

  const { pickup, drop } = input
  const order = await createOrder({
    module, flow, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      if (promo) {
        await lockPromo(tx, promo.id)
        await findPromo(customerId, input.promoCode, tx)
      }
      await tx.taxiRide.create({
        data: {
          orderId: id,
          service: input.service,
          vehicleTypeId: input.vehicleTypeId,
          zoneId: trip.zoneId,
          // A ride for later does not stop the customer from riding until then.
          liveCustomerId: isLater ? null : customerId,
          pickupLatitude: pickup.latitude, pickupLongitude: pickup.longitude, pickupAddress: pickup.address,
          dropLatitude: drop.latitude, dropLongitude: drop.longitude, dropAddress: drop.address,
          stops: input.stops,
          distanceMeters: trip.route.meters,
          durationMinutes: trip.route.minutes,
          rule,
          fare,
          promoId: promo?.id,
          discountPaise,
          insurancePaise,
          insurance: plan?.name ?? '',
          ...(goods ? { parcel: goods.details, dropOtp: newOtp() } : {}),
          ...(input.service === 'outstation' && input.outstation
            ? { outstation: { ...input.outstation, days: trip.days ?? 1 } }
            : {}),
          paymentMethod: input.paymentMethod,
          startOtp: newOtp(),
          scheduledFor: trip.startsAt,
        },
      })
    },
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw ApiError.conflict('You already have a ride in progress.', 'RIDE_IN_PROGRESS')
    }
    throw error
  })
  // If this fails, the worker starts the search.
  if (!isLater) await startSearch(order.id).catch(ignoreLostRace)
  return get(scope, order.id)
}

/** Someone else already made this change, so there is nothing left to do. */
function ignoreLostRace(error: unknown) {
  if (!(error instanceof ApiError)) throw error
}

export async function rate(customerId: string, id: string, input: { rating: number; review: string }) {
  const { count } = await db.taxiRide.updateMany({
    where: { orderId: id, rating: null, order: { customerId, status: 'completed' } },
    data: input,
  })
  if (!count) throw ApiError.conflict('This ride cannot be rated.', 'CANNOT_RATE')
  return get(customerScope(customerId), id)
}

/** Customers can cancel until the trip starts, for a fee when the rule says so. An admin can always cancel. */
export async function cancel(scope: Scope, id: string, reason: string) {
  const row = await find(scope, id)
  const isAdmin = scope.viewer === 'admin'
  if (row.order.status === 'cancelled') return get(scope, id)
  if (!isAdmin && ['started', 'arrived'].includes(row.order.status)) {
    throw ApiError.conflict('A ride cannot be cancelled after it has started.', 'ALREADY_STARTED')
  }
  await changeOrderStatus({
    module, flow, id, to: 'cancelled', actorId: scope.actorId, reason,
    alsoSave: async (tx, before) => {
      const ride = await tx.taxiRide.findUniqueOrThrow({ where: { orderId: id } })
      // Read again: the trip may have started a moment ago.
      if (!isAdmin && ['started', 'arrived'].includes(before.status)) {
        throw ApiError.conflict('A ride cannot be cancelled after it has started.', 'ALREADY_STARTED')
      }
      const fee = isAdmin ? 0 : cancellationFee(ruleOf(ride), { ...ride, totalPaise: priceOf(ride).totalPaise }, new Date())
      await tx.taxiRide.update({
        where: { orderId: id },
        data: {
          liveCustomerId: null, liveDriverId: null, cancelFeePaise: fee, cancelReason: reason,
          cancelledBy: scope.viewer,
        },
      })
      await tx.taxiOffer.updateMany({ where: { orderId: id, status: { in: ['offered', 'bid'] } }, data: { status: 'closed' } })
      if (fee) await tx.taxiDue.create({ data: { orderId: id, customerId: before.customerId, amountPaise: fee } })
    },
  })
  void closeCards(id)
  if (isAdmin) await recordAudit(scope.actorId, 'mobility.ride.cancel', 'order', id, { reason })
  return get(scope, id)
}

/* ---------- Driver ---------- */

/** Every try is counted before the code is compared, so tries at the same moment are not free. */
async function checkOtp(ride: TaxiRide, which: 'start' | 'drop', code: string | undefined) {
  if (!code) throw ApiError.validation({ code: 'Enter the 4-digit code.' })
  const orderId = ride.orderId
  const counted =
    which === 'start'
      ? await db.taxiRide.updateMany({ where: { orderId, startOtpAttempts: { lt: OTP_TRIES } }, data: { startOtpAttempts: { increment: 1 } } })
      : await db.taxiRide.updateMany({ where: { orderId, dropOtpAttempts: { lt: OTP_TRIES } }, data: { dropOtpAttempts: { increment: 1 } } })
  if (!counted.count) throw new ApiError(429, 'Too many wrong codes. Please contact support.', 'OTP_LOCKED')
  if (code !== (which === 'start' ? ride.startOtp : ride.dropOtp)) throw ApiError.validation({ code: 'This code is wrong.' })
}

export async function driverStep(driverId: string, id: string, step: DriverStep) {
  const scope = driverScope(driverId)
  const row = await find(scope, id)
  const status = row.order.status as RideState
  if (status === step.to) return get(scope, id) // A repeated tap.
  if (!(flow.transitions[status] as readonly RideState[]).includes(step.to)) {
    throw ApiError.conflict('This step is not possible now. Please refresh.', 'INVALID_TRANSITION')
  }

  if (step.to === 'arriving') {
    const driver = await db.driver.findUniqueOrThrow({ where: { accountId: driverId } })
    const { latitude, longitude } = driver
    if (latitude === null || longitude === null || metersBetween({ latitude, longitude }, pickupOf(row)) > ARRIVAL_METERS) {
      throw ApiError.conflict('You are not at the pickup yet.', 'NOT_AT_PICKUP')
    }
  }
  if (step.to === 'started') await checkOtp(row, 'start', step.code)
  if (step.to === 'completed' && row.dropOtp) await checkOtp(row, 'drop', step.code)

  await changeOrderStatus({
    module, flow, id, to: step.to, actorId: driverId,
    alsoSave: async (tx) => {
      const now = new Date()
      const ride = await tx.taxiRide.findUniqueOrThrow({ where: { orderId: id } })
      if (ride.liveDriverId !== driverId) throw ApiError.notFound('Ride')
      const save = (data: Prisma.TaxiRideUpdateInput) => tx.taxiRide.update({ where: { orderId: id }, data })
      if (step.to === 'arriving') await save({ arrivedAt: now })
      if (step.to === 'started') {
        await save({ startedAt: now, waitingPaise: waitingCharge(ruleOf(ride), ride.arrivedAt, now, ride.scheduledFor) })
      }
      if (step.to === 'completed') await complete(tx, ride, row.order.customerId, now)
    },
  })
  return get(scope, id)
}

/** The final bill, with old cancellation fees. A cash ride is paid and settled at once. */
async function complete(tx: Prisma.TransactionClient, ride: TaxiRide, customerId: string, now: Date) {
  const { orderId } = ride
  // The receiver of a parcel does not pay the old fees of its sender. Those wait for the next ride.
  const isPaidByReceiver = (ride.parcel as RideDto['parcel'])?.payer === 'receiver'
  if (!isPaidByReceiver) {
    await tx.taxiDue.updateMany({ where: { customerId, recoveredByOrderId: null }, data: { recoveredByOrderId: orderId } })
  }
  const { _sum } = await tx.taxiDue.aggregate({ where: { recoveredByOrderId: orderId }, _sum: { amountPaise: true } })
  const isCash = ride.paymentMethod === 'cash'
  const done = await tx.taxiRide.update({
    where: { orderId },
    data: {
      completedAt: now, liveCustomerId: null, liveDriverId: null, duePaise: _sum.amountPaise ?? 0,
      ...(isCash ? { paymentStatus: 'paid' } : {}),
    },
  })
  const { totalPaise, driverPaise } = priceOf(done)
  await tx.taxiRide.update({ where: { orderId }, data: { driverPaise } })
  await tx.order.update({ where: { id: orderId }, data: { totalPaise } })
  if (isCash) await settle(tx, done, now)
}

/**
 * Books the driver's share, once. With cash the driver already holds the whole bill and owes the rest.
 * An online ride is settled only after our server has checked the payment.
 */
async function settle(tx: Prisma.TransactionClient, ride: TaxiRide, now: Date) {
  if (!ride.driverId) return
  const { totalPaise, driverPaise } = priceOf(ride)
  const isCash = ride.paymentMethod === 'cash'
  await postEntry(tx, {
    accountId: ride.driverId,
    amountPaise: isCash ? driverPaise - totalPaise : driverPaise,
    kind: isCash ? 'ride.cash' : 'ride.online',
    reference: `ride:${ride.orderId}`,
  })
  const { order } = await tx.taxiRide.update({
    where: { orderId: ride.orderId }, data: { settledAt: now }, include: { order: true },
  })
  await rewardReferral(tx, order.customerId, 'customer')
  await rewardReferral(tx, ride.driverId, 'driver')
}

/* ---------- Paying after the trip ---------- */

const toPay = (orderId: string) =>
  ({ orderId, paymentMethod: 'online', paymentStatus: 'pending', order: { status: 'completed' } }) satisfies Prisma.TaxiRideWhereInput

export async function amountDue(tx: Prisma.TransactionClient, orderId: string) {
  const ride = await tx.taxiRide.findFirst({ where: toPay(orderId) })
  if (!ride) throw ApiError.conflict('There is nothing to pay for this ride.', 'NOTHING_TO_PAY')
  return priceOf(ride).totalPaise
}

/** False when the ride was paid another way, or its price changed since the payment was started. */
export async function onPaid(tx: Prisma.TransactionClient, orderId: string, amountPaise: number) {
  const ride = await tx.taxiRide.findFirst({ where: toPay(orderId) })
  if (!ride || priceOf(ride).totalPaise !== amountPaise) return false
  const { count } = await tx.taxiRide.updateMany({
    where: { ...toPay(orderId), tipPaise: ride.tipPaise }, data: { paymentStatus: 'paid' },
  })
  if (count) await settle(tx, ride, new Date())
  return count > 0
}

/** The online payment does not work, so the driver takes cash. */
export async function takeCash(driverId: string, id: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.taxiRide.updateMany({
      where: { ...toPay(id), driverId }, data: { paymentMethod: 'cash', paymentStatus: 'paid' },
    })
    if (!count) throw ApiError.conflict('This ride is already paid.', 'ALREADY_PAID')
    await settle(tx, await tx.taxiRide.findUniqueOrThrow({ where: { orderId: id } }), new Date())
  })
  return get(driverScope(driverId), id)
}

/** The whole tip goes to the driver. With cash the customer simply hands it over. */
export async function tip(customerId: string, id: string, tipPaise: number) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.taxiRide.updateMany({ where: { ...toPay(id), order: { status: 'completed', customerId } }, data: { tipPaise } })
    if (!count) throw ApiError.conflict('A tip can be added before you pay for a finished ride.', 'CANNOT_TIP')
    const { totalPaise, driverPaise } = priceOf(await tx.taxiRide.findUniqueOrThrow({ where: { orderId: id } }))
    await tx.taxiRide.update({ where: { orderId: id }, data: { driverPaise } })
    await tx.order.update({ where: { id }, data: { totalPaise } })
  })
  return get(customerScope(customerId), id)
}

/* ---------- While no driver is found ---------- */

/** Changes a ride that is still searching. A driver who accepts at the same moment wins, and nothing changes. */
async function changeWhileSearching(customerId: string, id: string, data: (ride: TaxiRide) => Prisma.TaxiRideUncheckedUpdateInput) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id, module, customerId, status: 'searching' } })
    const { count } = await tx.order.updateMany({
      where: { id, status: 'searching', version: order?.version ?? -1 }, data: { version: { increment: 1 } },
    })
    if (!count) throw ApiError.conflict('This ride can no longer be changed.', 'NOT_SEARCHING')
    const ride = await tx.taxiRide.findUniqueOrThrow({ where: { orderId: id } })
    const changed = await tx.taxiRide.update({
      where: { orderId: id }, data: { ...data(ride), searchStartedAt: new Date(), searchedAt: null },
    })
    await tx.order.update({ where: { id }, data: { totalPaise: priceOf(changed).totalPaise } })
    // Everyone is asked again: the ride is worth another look.
    await tx.taxiOffer.updateMany({ where: { orderId: id }, data: { status: 'expired' } })
  })
  await askDrivers(id)
  return get(customerScope(customerId), id)
}

export async function boost(customerId: string, id: string, boostPaise: number) {
  const { maxBoostBps } = await getSettings()
  return changeWhileSearching(customerId, id, (ride) => {
    const most = Math.floor(((ride.fare as FareLines).totalPaise * maxBoostBps) / 10_000)
    if (boostPaise <= ride.boostPaise) throw ApiError.validation({ boostPaise: 'Choose a higher price.' })
    if (boostPaise > most) throw ApiError.validation({ boostPaise: `You can add up to Rs ${Math.floor(most / 100)}.` })
    return { boostPaise }
  })
}

const priceAgain = (ride: TaxiRide) =>
  priceTrip({
    service: 'ride', pickup: pickupOf(ride), drop: dropOf(ride), stops: ride.stops as (Point & { address: string })[],
    scheduledFor: null, outstation: null,
  })

/** Other vehicles with a driver nearby, when the chosen one is hard to find. Only for normal rides. */
export async function alternatives(customerId: string, id: string): Promise<RideAlternativeDto[]> {
  const ride = await find(customerScope(customerId), id)
  if (ride.service !== 'ride' || ride.order.status !== 'searching') return []
  const [{ vehicles }, { maxRadiusKm }] = await Promise.all([priceAgain(ride), getSettings()])
  const others = vehicles.filter(({ vehicle, rule }) => vehicle.id !== ride.vehicleTypeId && rule.paymentMethods.includes(ride.paymentMethod as 'cash'))
  const found = await Promise.all(
    others.map(async ({ vehicle, fare }) => {
      const [nearest] = await nearbyDrivers({
        service: 'ride', vehicleTypes: vehicle.driverVehicles, around: pickupOf(ride), radiusKm: maxRadiusKm,
      })
      return nearest
        ? [{
            vehicleTypeId: vehicle.id, name: vehicle.name, imageUrl: vehicle.imageUrl, kind: kindOf(vehicle),
            totalPaise: fare.totalPaise + ride.insurancePaise, metersAway: nearest.meters, etaMinutes: cityMinutes(nearest.meters),
          }]
        : []
    })
  )
  return found.flat().sort((a, b) => a.metersAway - b.metersAway).slice(0, 3)
}

/** A promo code and an added price belong to the first vehicle, so they do not move along. */
export async function switchVehicle(customerId: string, id: string, input: { vehicleTypeId: string; expectedTotalPaise: number }) {
  const ride = await find(customerScope(customerId), id)
  if (ride.service !== 'ride') throw ApiError.conflict('The vehicle of this trip cannot be changed.', 'CANNOT_SWITCH')
  const { vehicles } = await priceAgain(ride)
  const next = vehicles.find(({ vehicle }) => vehicle.id === input.vehicleTypeId)
  if (!next || !next.rule.paymentMethods.includes(ride.paymentMethod as 'cash')) {
    throw ApiError.conflict('This vehicle is not available for this trip.', 'VEHICLE_NOT_AVAILABLE')
  }
  if (next.fare.totalPaise + ride.insurancePaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  }
  return changeWhileSearching(customerId, id, () => ({
    vehicleTypeId: input.vehicleTypeId, rule: next.rule, fare: next.fare, boostPaise: 0, discountPaise: 0, promoId: null,
  }))
}
