import {
  fareRuleSchema,
  type FareLines,
  type Place,
  type RideDto,
  type RidePaymentMethod,
  type RideService,
  type RideState,
} from '@contracts/mobility'
import { db } from '@/config/database'
import type { Prisma, TaxiRide } from '@/generated/prisma/client'
import { unreadOf } from './chat.service'
import { cancellationFee, splitFare } from './fare'
import { kindOf } from './nearby.service'

export type Viewer = 'customer' | 'driver' | 'admin'
export const parts = { order: true, vehicleType: true, offers: true } satisfies Prisma.TaxiRideInclude
export type Row = Prisma.TaxiRideGetPayload<{ include: typeof parts }>

const beforeStart: RideState[] = ['scheduled', 'searching', 'accepted', 'arriving']
const finished: RideState[] = ['completed', 'cancelled']

export const pickupOf = (ride: TaxiRide): Place => ({
  latitude: ride.pickupLatitude, longitude: ride.pickupLongitude, address: ride.pickupAddress,
})
export const dropOf = (ride: TaxiRide): Place => ({
  latitude: ride.dropLatitude, longitude: ride.dropLongitude, address: ride.dropAddress,
})
export const ruleOf = (ride: TaxiRide) => fareRuleSchema.parse(ride.rule)

/** The whole bill, and how it is shared. */
export function priceOf(ride: TaxiRide) {
  const { totalPaise, surgePaise } = ride.fare as FareLines
  return splitFare(ruleOf(ride), {
    earnedPaise: totalPaise + ride.boostPaise + ride.waitingPaise,
    surgePaise,
    tipPaise: ride.tipPaise,
    platformOnlyPaise: ride.insurancePaise + ride.duePaise,
    discountPaise: ride.discountPaise,
  })
}

type DriverCard = NonNullable<RideDto['driver']>

/** Prices that drivers asked for and that are still open. */
function bidsOf(row: Row, cards: Map<string, DriverCard>): RideDto['bids'] {
  const now = new Date()
  return row.offers
    .filter((offer) => offer.status === 'bid' && offer.expiresAt > now)
    .flatMap(({ driverId, bidPaise, distanceMeters, expiresAt }) => {
      const card = cards.get(driverId)
      if (!card) return []
      return {
        driverId, name: card.name, vehicleNumber: card.vehicleNumber, rating: card.rating, metersToPickup: distanceMeters,
        totalPaise: priceOf({ ...row, boostPaise: row.boostPaise + bidPaise }).totalPaise, expiresAt: expiresAt.toISOString(),
      }
    })
    .sort((a, b) => a.totalPaise - b.totalPaise)
}

/** Each person sees only what they need. */
function toDto(
  row: Row, viewer: Viewer, customer: { name: string; phone: string } | undefined, cards: Map<string, DriverCard>, unread: number
): RideDto {
  const status = row.order.status as RideState
  const isLive = !finished.includes(status)
  const { totalPaise, driverPaise } = priceOf(row)
  const driver = row.driverId ? cards.get(row.driverId) : undefined
  const showCodes = viewer === 'customer' && isLive
  return {
    id: row.orderId,
    service: row.service as RideService,
    status,
    vehicle: row.vehicleType.name,
    vehicleTypeId: row.vehicleTypeId,
    vehicleKind: kindOf(row.vehicleType),
    vehicleImageUrl: row.vehicleType.imageUrl,
    pickup: pickupOf(row),
    drop: dropOf(row),
    stops: row.stops as Place[],
    distanceMeters: row.distanceMeters,
    durationMinutes: row.durationMinutes,
    // Rides from before the own price have no line for it.
    fare: { ...(row.fare as FareLines), offeredPaise: (row.fare as Partial<FareLines>).offeredPaise ?? 0 },
    waitingPaise: row.waitingPaise,
    duePaise: row.duePaise,
    boostPaise: row.boostPaise,
    tipPaise: row.tipPaise,
    discountPaise: row.discountPaise,
    insurancePaise: row.insurancePaise,
    insurance: row.insurance,
    totalPaise,
    driverPaise: viewer === 'customer' ? null : driverPaise,
    paymentMethod: row.paymentMethod as RidePaymentMethod,
    paymentStatus: row.paymentStatus as RideDto['paymentStatus'],
    outstation: row.outstation as RideDto['outstation'],
    parcel: row.parcel as RideDto['parcel'],
    startOtp: showCodes ? row.startOtp : null,
    dropOtp: showCodes ? row.dropOtp : null,
    customer: {
      name: customer?.name ?? '',
      // A driver can call during the ride, not after it.
      phone: viewer === 'driver' && !isLive ? null : (customer?.phone ?? null),
    },
    driver: driver ? { ...driver, location: isLive || viewer === 'admin' ? driver.location : null } : null,
    bids: status === 'searching' && viewer !== 'driver' ? bidsOf(row, cards) : [],
    scheduledFor: row.scheduledFor.toISOString(),
    cancelledBy: row.cancelledBy,
    cancelReason: row.cancelReason,
    cancelFeePaise: row.cancelFeePaise,
    cancelNowPaise: beforeStart.includes(status) ? cancellationFee(ruleOf(row), { ...row, totalPaise }, new Date()) : null,
    rating: row.rating,
    unread,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function toDtos(rows: Row[], viewer: Viewer) {
  const bidders = rows.flatMap((row) => row.offers.filter((offer) => offer.status === 'bid').map((offer) => offer.driverId))
  const driverIds = [...new Set([...bidders, ...rows.flatMap((row) => row.driverId ?? [])])]
  const [customers, drivers, ratings, unread] = await Promise.all([
    db.account.findMany({ where: { id: { in: rows.map((row) => row.order.customerId) } } }),
    db.driver.findMany({ where: { accountId: { in: driverIds } }, include: { account: true } }),
    db.taxiRide.groupBy({ by: ['driverId'], where: { driverId: { in: driverIds }, rating: { not: null } }, _avg: { rating: true } }),
    viewer === 'admin' ? new Map<string, number>() : unreadOf(rows, viewer),
  ])
  const customerById = new Map(customers.map((account) => [account.id, account]))
  const ratingById = new Map(ratings.map((row) => [row.driverId, row._avg.rating]))
  const driverById = new Map(
    drivers.map((driver): [string, DriverCard] => [
      driver.accountId,
      {
        name: driver.account.name,
        phone: driver.account.phone,
        vehicleNumber: driver.vehicleNumber,
        vehicleModel: driver.vehicleModel,
        location:
          driver.latitude === null || driver.longitude === null
            ? null
            : { latitude: driver.latitude, longitude: driver.longitude },
        rating: ratingById.get(driver.accountId) ?? null,
      },
    ])
  )
  return rows.map((row) => toDto(row, viewer, customerById.get(row.order.customerId), driverById, unread.get(row.orderId) ?? 0))
}
