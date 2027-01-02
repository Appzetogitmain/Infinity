import type { Place, RideDto, RideOfferDto, RideService, TaxiSettings } from '@contracts/mobility'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { busyDrivers, claimDriver, isBusy } from '@/core/dispatch/busy'
import { nearbyDrivers } from '@/core/dispatch/nearby'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { readyDriver } from '@/core/partners-kyc/drivers'
import { Prisma, type TaxiRide, type TaxiVehicleType } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { mobilityFlow as flow } from './mobility.flow'
import { dropOf, pickupOf, priceOf } from './rides.view'
import { getSettings } from './settings.service'

/**
 * Finds a driver. Everything is kept in the database, so a restart loses nothing.
 * A round asks the nearest drivers. When all of them refuse or do not answer, the next round starts.
 */
const module = 'mobility'
const seconds = (count: number) => count * 1000
/** A scheduled ride starts looking this long before its time. */
const RELEASE_AHEAD = 10 * 60_000
/** A scheduled ride that could not start is given up this long after its time. */
const GIVE_UP_AFTER = 20 * 60_000
/** How long a customer can accept the price a driver asked for. */
const BID_LASTS = 60_000
/** A driver who accepted but never started the trip is let go after this long. */
const STUCK_AFTER = 2 * 60 * 60_000
/** The least time between two rounds of one ride. */
const ROUND_PAUSE = 2_000

/** Offers a driver or the customer can still act on. */
const open = { in: ['offered', 'bid'] }

const isUniqueError = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'

/** The search starts near the pickup and grows evenly. */
export function radiusAt(elapsedMs: number, { searchRadiusKm, maxRadiusKm, expandSeconds }: TaxiSettings) {
  if (!expandSeconds) return maxRadiusKm
  return searchRadiusKm + (maxRadiusKm - searchRadiusKm) * Math.min(1, elapsedMs / seconds(expandSeconds))
}

/** Moves a ride to "searching" and asks the first drivers. */
export async function startSearch(orderId: string) {
  try {
    await changeOrderStatus({
      module, flow, id: orderId, to: 'searching',
      alsoSave: async (tx, order) => {
        await tx.taxiRide.update({
          where: { orderId },
          data: { liveCustomerId: order.customerId, searchStartedAt: new Date(), searchRound: 0, searchedAt: null },
        })
      },
    })
  } catch (error) {
    if (isUniqueError(error)) throw ApiError.conflict('You already have a ride in progress.', 'RIDE_IN_PROGRESS')
    throw error
  }
  await askDrivers(orderId)
}

/** One round. Does nothing when a driver can still answer or another worker runs the round. */
export async function askDrivers(orderId: string) {
  const now = new Date()
  const ride = await db.taxiRide.findFirst({
    where: { orderId, order: { status: 'searching' } },
    include: { vehicleType: true, offers: true },
  })
  if (!ride?.searchStartedAt) return 0
  const asked = ride.offers.filter((offer) => open.in.includes(offer.status) && offer.expiresAt > now).map((offer) => offer.driverId)
  // Nobody waits for a driver who took another job meanwhile, such as a food order.
  if (asked.length && (await busyDrivers(asked)).size < asked.length) return 0
  const round = ride.searchRound + 1
  const { count } = await db.taxiRide.updateMany({
    where: { orderId, searchRound: ride.searchRound },
    data: { searchRound: round, searchedAt: now },
  })
  if (!count) return 0

  const settings = await getSettings()
  const near = await nearbyDrivers({
    service: ride.service,
    vehicleTypes: ride.vehicleType.driverVehicles,
    around: { latitude: ride.pickupLatitude, longitude: ride.pickupLongitude },
    radiusKm: radiusAt(now.getTime() - ride.searchStartedAt.getTime(), settings),
  })
  // Someone who refused or gave the ride back is never asked again. Someone who did not answer in time may be.
  const unavailable = new Set(ride.offers.filter((offer) => offer.status === 'rejected').map((offer) => offer.driverId))
  const missed = new Set(ride.offers.map((offer) => offer.driverId))
  const chosen = near
    .filter((driver) => !unavailable.has(driver.accountId))
    .sort((a, b) => Number(missed.has(a.accountId)) - Number(missed.has(b.accountId)) || a.meters - b.meters)
    .slice(0, settings.driversPerRound)

  const expiresAt = new Date(now.getTime() + seconds(settings.answerSeconds))
  await db.$transaction(
    chosen.map(({ accountId: driverId, meters }) => {
      const offer = { round, status: 'offered', bidPaise: 0, distanceMeters: meters, expiresAt }
      return db.taxiOffer.upsert({
        where: { orderId_driverId: { orderId, driverId } },
        create: { orderId, driverId, ...offer },
        update: offer,
      })
    })
  )
  void pushRequest(async () => ({
    to: chosen.map(({ accountId }) => accountId),
    request: {
      key: orderId,
      title: ride.service === 'parcel' ? 'New parcel' : 'New ride',
      amountPaise: priceOf(ride).driverPaise,
      line1: `Pickup: ${ride.pickupAddress}`,
      line2: `Drop: ${ride.dropAddress}`,
      accept: { path: `/mobility/driver/offers/${orderId}/accept` },
      seconds: settings.answerSeconds,
    },
  }))
  return chosen.length
}

/** What a driver can ask for: every step up to the maximum of the vehicle. */
function bidChoices({ bidStepPaise, bidMaxPaise }: TaxiVehicleType) {
  if (!bidStepPaise) return []
  const steps = Math.min(10, Math.floor(bidMaxPaise / bidStepPaise))
  return Array.from({ length: steps }, (_, index) => (index + 1) * bidStepPaise)
}

const isForLater = ({ scheduledFor, createdAt }: TaxiRide) => scheduledFor.getTime() - createdAt.getTime() > RELEASE_AHEAD
/** What is sent, without the names and numbers. */
function parcelOf(saved: unknown): RideOfferDto['parcel'] {
  if (!saved) return null
  const { goods, weight, payer } = saved as NonNullable<RideDto['parcel']>
  return { goods, weight, payer }
}

/** Rides this driver can answer now. None while they have a job. The customer's name and number are not shown yet. */
export async function offersFor(driverId: string): Promise<RideOfferDto[]> {
  await readyDriver(driverId)
  if (await isBusy(driverId)) return []
  const rows = await db.taxiOffer.findMany({
    where: { driverId, status: open, expiresAt: { gt: new Date() }, ride: { order: { status: 'searching' } } },
    include: { ride: { include: { vehicleType: true } } },
    orderBy: { distanceMeters: 'asc' },
  })
  return rows.map(({ ride, distanceMeters, expiresAt, status, bidPaise }) => {
    const { totalPaise, driverPaise } = priceOf(ride)
    const hasAsked = status === 'bid'
    return {
      rideId: ride.orderId,
      service: ride.service as RideService,
      vehicle: ride.vehicleType.name,
      pickup: pickupOf(ride),
      drop: dropOf(ride),
      metersToPickup: distanceMeters,
      distanceMeters: ride.distanceMeters,
      durationMinutes: ride.durationMinutes,
      stops: ride.stops as Place[],
      scheduledFor: isForLater(ride) ? ride.scheduledFor.toISOString() : null,
      outstation: ride.outstation as RideOfferDto['outstation'],
      parcel: parcelOf(ride.parcel),
      totalPaise,
      driverPaise,
      paymentMethod: ride.paymentMethod as RideOfferDto['paymentMethod'],
      bidChoicesPaise: hasAsked ? [] : bidChoices(ride.vehicleType),
      askedPaise: hasAsked ? bidPaise : null,
      expiresAt: expiresAt.toISOString(),
    }
  })
}

const driverBusy = () => ApiError.conflict('Finish the job you have first.', 'DRIVER_BUSY')

/** The driver wants more for this ride. The customer decides; until then nothing changes. */
export async function bid(driverId: string, orderId: string, extraPaise: number) {
  const ride = await db.taxiRide.findUnique({ where: { orderId }, include: { vehicleType: true } })
  if (!ride) throw ApiError.notFound('Ride')
  await readyDriver(driverId, ride.service as RideService)
  if (await isBusy(driverId)) throw driverBusy()
  if (!bidChoices(ride.vehicleType).includes(extraPaise)) throw ApiError.validation({ extraPaise: 'Choose one of the prices.' })
  const { count } = await db.taxiOffer.updateMany({
    where: { orderId, driverId, status: 'offered', expiresAt: { gt: new Date() }, ride: { order: { status: 'searching' } } },
    data: { status: 'bid', bidPaise: extraPaise, expiresAt: new Date(Date.now() + BID_LASTS) },
  })
  if (!count) throw ApiError.conflict('This ride is no longer available.', 'RIDE_TAKEN')
}

/** Only one driver gets the ride, even when several tap at the same moment. */
export const accept = (driverId: string, orderId: string) => assign(driverId, orderId, driverId, 'offered')
/** The customer takes the price a driver asked for. */
export const acceptBid = (customerId: string, orderId: string, driverId: string) => assign(driverId, orderId, customerId, 'bid')

/** The customer does not want this price. The driver is not asked again for this ride, and others are. */
export async function rejectBid(customerId: string, orderId: string, driverId: string) {
  const { count } = await db.taxiOffer.updateMany({
    where: { orderId, driverId, status: 'bid', ride: { order: { customerId } } }, data: { status: 'rejected' },
  })
  if (count) await askDrivers(orderId)
}

/** The ride was taken or cancelled, so its card leaves the phones of the drivers who were asked. */
export const closeCards = (orderId: string, exceptDriverId?: string) =>
  pushClosed(orderId, async () => {
    const offers = await db.taxiOffer.findMany({
      where: { orderId, ...(exceptDriverId ? { driverId: { not: exceptDriverId } } : {}) }, select: { driverId: true },
    })
    return offers.map((offer) => offer.driverId)
  })

async function assign(driverId: string, orderId: string, actorId: string, from: 'offered' | 'bid') {
  const ride = await db.taxiRide.findFirst({
    where: { orderId, ...(from === 'bid' ? { order: { customerId: actorId } } : {}) },
  })
  if (!ride) throw ApiError.notFound('Ride')
  if (ride.liveDriverId === driverId) return
  const isBid = from === 'bid'
  const taken = () =>
    isBid
      ? ApiError.conflict('This driver is no longer available.', 'DRIVER_GONE')
      : ApiError.conflict('This ride is no longer available.', 'RIDE_TAKEN')
  await readyDriver(driverId, ride.service as RideService).catch((error: unknown) => {
    // The reason is meant for the driver, not for the customer.
    throw isBid && error instanceof ApiError ? taken() : error
  })
  try {
    await changeOrderStatus({
      module, flow, id: orderId, to: 'accepted', actorId,
      alsoSave: async (tx) => {
        if (!(await claimDriver(tx, driverId, orderId))) throw isBid ? taken() : driverBusy()
        const now = new Date()
        const { count } = await tx.taxiOffer.updateMany({
          where: { orderId, driverId, status: from, expiresAt: { gt: now } },
          data: { status: 'accepted' },
        })
        if (!count) throw taken()
        const { bidPaise } = await tx.taxiOffer.findUniqueOrThrow({ where: { orderId_driverId: { orderId, driverId } } })
        const agreed = await tx.taxiRide.update({
          where: { orderId },
          data: {
            driverId, liveDriverId: driverId, acceptedAt: now, arrivedAt: null, startOtpAttempts: 0,
            boostPaise: { increment: bidPaise },
          },
        })
        if (bidPaise) await tx.order.update({ where: { id: orderId }, data: { totalPaise: priceOf(agreed).totalPaise } })
        await tx.taxiOffer.updateMany({ where: { orderId, status: open }, data: { status: 'closed' } })
      },
    })
  } catch (error) {
    if (isUniqueError(error)) throw isBid ? taken() : driverBusy()
    if (error instanceof ApiError && ['ORDER_CHANGED', 'INVALID_TRANSITION'].includes(error.code)) throw taken()
    throw error
  }
  void closeCards(orderId, driverId)
  // The driver has the ride. If this fails, the other offers run out by themselves.
  await freeOtherOffers(driverId, orderId).catch((error: Error) =>
    logger.error({ orderId, error: error.message }, 'Could not free the other offers of a driver')
  )
}

/**
 * This driver took one ride and cannot answer the others any more, so their customers do not wait for the answer.
 * Outside the transaction of the accept: two drivers who take each other's rides would otherwise lock each other out.
 */
async function freeOtherOffers(driverId: string, acceptedId: string) {
  const freed = await db.taxiOffer.updateManyAndReturn({
    where: { driverId, status: open, orderId: { not: acceptedId } },
    data: { status: 'closed' },
    select: { orderId: true },
  })
  await Promise.all(
    freed.map(({ orderId }) => {
      void pushClosed(orderId, () => Promise.resolve([driverId]))
      return askDrivers(orderId) // does nothing while another driver can still answer
    })
  )
}

export async function refuse(driverId: string, orderId: string) {
  const { count } = await db.taxiOffer.updateMany({
    where: { orderId, driverId, status: open },
    data: { status: 'rejected' },
  })
  if (count) await askDrivers(orderId)
}

/** The driver gives the ride back before the trip starts. It is offered to others at once. */
export async function giveBack(driverId: string, orderId: string, reason: string) {
  const ride = await db.taxiRide.findFirst({ where: { orderId, driverId, liveDriverId: driverId } })
  if (!ride) throw ApiError.notFound('Ride')
  await changeOrderStatus({
    module, flow, id: orderId, to: 'searching', actorId: driverId, reason,
    alsoSave: async (tx) => {
      // A higher price was agreed with this driver only.
      const { bidPaise } = await tx.taxiOffer.findUniqueOrThrow({ where: { orderId_driverId: { orderId, driverId } } })
      const open = await tx.taxiRide.update({
        where: { orderId },
        data: {
          driverId: null, liveDriverId: null, acceptedAt: null, arrivedAt: null,
          searchStartedAt: new Date(), searchedAt: null, boostPaise: { decrement: bidPaise },
        },
      })
      if (bidPaise) await tx.order.update({ where: { id: orderId }, data: { totalPaise: priceOf(open).totalPaise } })
      await tx.taxiOffer.updateMany({ where: { orderId, driverId }, data: { status: 'rejected' } })
    },
  })
  await askDrivers(orderId)
}

/** `isStillDue` is asked again inside the transaction: a driver may have taken the ride since the sweep listed it. */
async function cancelBySystem(id: string, reason: string, isStillDue: (status: string, ride: TaxiRide) => boolean) {
  await changeOrderStatus({
    module, flow, id, to: 'cancelled', reason,
    alsoSave: async (tx, before) => {
      const ride = await tx.taxiRide.findUniqueOrThrow({ where: { orderId: id } })
      if (!isStillDue(before.status, ride)) throw ApiError.conflict('This ride was just updated.', 'ORDER_CHANGED')
      await tx.taxiRide.update({
        where: { orderId: id },
        data: { liveCustomerId: null, liveDriverId: null, cancelledBy: 'system', cancelReason: reason },
      })
      await tx.taxiOffer.updateMany({ where: { orderId: id, status: open }, data: { status: 'closed' } })
    },
  })
  void closeCards(id)
}

/** Runs every few seconds in the worker: old offers, next rounds, searches without a driver and scheduled rides. */
export async function sweep() {
  const now = Date.now()
  const ago = (ms: number) => new Date(now - ms)
  const { maxSearchSeconds } = await getSettings()
  await db.taxiOffer.updateMany({
    where: { status: open, expiresAt: { lte: new Date(now) } },
    data: { status: 'expired' },
  })

  /** One ride that fails must not stop the others. */
  const each = async (rows: { orderId: string }[], run: (orderId: string) => Promise<unknown>) => {
    for (const { orderId } of rows) {
      await run(orderId).catch((error: Error) => {
        if (!(error instanceof ApiError)) logger.error({ orderId, error: error.message }, 'Ride sweep failed')
      })
    }
  }
  const searching = { order: { status: 'searching' } }
  const scheduled = { order: { status: 'scheduled' } }
  const pick = { select: { orderId: true }, take: 200 } as const

  // A ride for later starts looking before its time, and is not given up before it.
  const gaveUp = ago(seconds(maxSearchSeconds))
  await each(
    await db.taxiRide.findMany({
      where: { ...searching, searchStartedAt: { lte: gaveUp }, scheduledFor: { lte: gaveUp } }, ...pick,
    }),
    (id) =>
      cancelBySystem(id, 'No driver was found.', (status, { searchStartedAt }) =>
        status === 'searching' && searchStartedAt !== null && searchStartedAt <= gaveUp
      )
  )
  await each(
    await db.taxiRide.findMany({
      where: { ...searching, OR: [{ searchedAt: null }, { searchedAt: { lte: ago(ROUND_PAUSE) } }] }, ...pick,
    }),
    askDrivers
  )
  await each(
    await db.taxiRide.findMany({
      where: { order: { status: { in: ['accepted', 'arriving'] } }, acceptedAt: { lte: ago(STUCK_AFTER) } }, ...pick,
    }),
    (id) => cancelBySystem(id, 'The trip was never started.', (status) => ['accepted', 'arriving'].includes(status))
  )
  await each(
    await db.taxiRide.findMany({ where: { ...scheduled, scheduledFor: { lte: ago(GIVE_UP_AFTER) } }, ...pick }),
    (id) => cancelBySystem(id, 'The ride could not start at its time.', (status) => status === 'scheduled')
  )
  await each(
    await db.taxiRide.findMany({ where: { ...scheduled, scheduledFor: { lte: ago(-RELEASE_AHEAD) } }, ...pick }),
    startSearch
  )
}
