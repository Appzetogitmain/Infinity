import {
  fareRuleSchema, type FareLines, type FareRule, type QuoteRide, type RideQuote, type RideService, type VehicleNear,
} from '@contracts/mobility'
import { db } from '@/config/database'
import { isInside, type Point } from '@/core/location/geo'
import type { Route } from '@/core/location/route'
import type { TaxiVehicleType } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { outstationFare, priceRangeFor, rideFare, surgeFor, surgeSlotAt } from './fare'
import { nearestByVehicle, nearOf } from './nearby.service'
import { findPromo } from './promos.service'
import { roadThrough } from './road'
import { getSettings } from './settings.service'
import { getPaymentModes, isChoiceOn } from '@/core/settings/payment-modes'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const MIN_AHEAD = 30 * MINUTE
const MAX_AHEAD = 7 * DAY
const MAX_TRIP_DAYS = 30

export type Priced = { vehicle: TaxiVehicleType; rule: FareRule; fare: FareLines }
export type PricedTrip = {
  zoneId: string
  route: Route
  startsAt: Date
  /** Days of a round trip, or null. */
  days: number | null
  vehicles: Priced[]
}

/** A time for later must be 30 minutes to 7 days ahead. */
function startOf(scheduledFor: string | null, now: Date) {
  if (!scheduledFor) return now
  const at = new Date(scheduledFor)
  const ahead = at.getTime() - now.getTime()
  if (ahead < MIN_AHEAD) throw ApiError.validation({ scheduledFor: 'Choose a time at least 30 minutes from now.' })
  if (ahead > MAX_AHEAD) throw ApiError.validation({ scheduledFor: 'You can book up to 7 days ahead.' })
  return at
}

function roundTripDays(trip: QuoteRide['outstation'], startsAt: Date) {
  if (trip?.tripType !== 'round_trip' || !trip.returnAt) return null
  const away = new Date(trip.returnAt).getTime() - startsAt.getTime()
  if (away < 60 * MINUTE) throw ApiError.validation({ returnAt: 'Come back at least an hour after the start.' })
  if (away > MAX_TRIP_DAYS * DAY) throw ApiError.validation({ returnAt: `A trip can last ${MAX_TRIP_DAYS} days.` })
  return Math.ceil(away / DAY)
}

const covers = (zone: { polygon: unknown }, place: Point) => isInside(place, zone.polygon as Point[])

/** What can be booked here, before the drop is known. Empty outside our cities. */
export async function vehiclesAt({ service, ...place }: Point & { service: RideService }): Promise<VehicleNear[]> {
  const kindOfService = service === 'parcel' ? 'parcel' : 'ride'
  const zones = await db.taxiZone.findMany({ where: { isActive: true, isAirport: false, city: { isActive: true } } })
  const zone = zones.find((candidate) => covers(candidate, place))
  if (!zone) return []
  const [vehicles, fares] = await Promise.all([
    db.taxiVehicleType.findMany({
      where: { isActive: true, services: { has: kindOfService } }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.taxiFare.findMany({
      where: { isActive: true, service: kindOfService, cityId: zone.cityId, OR: [{ zoneId: zone.id }, { zoneId: null }] },
    }),
  ])
  const etaOf = await nearestByVehicle(kindOfService, vehicles, place)
  return vehicles.flatMap((vehicle) => {
    const own = fares.filter((fare) => fare.vehicleTypeId === vehicle.id)
    const saved = own.find((fare) => fare.zoneId) ?? own[0]
    if (!saved) return []
    const rule = fareRuleSchema.parse(saved.rule)
    return service === 'outstation' && !rule.outstation ? [] : [nearOf(vehicle, rule.description, etaOf(vehicle))]
  })
}

/** The one place that prices a trip. The quote and the booking both use it. */
export async function priceTrip(trip: Omit<QuoteRide, 'promoCode'>, goodsPaise = 0, now = new Date()): Promise<PricedTrip> {
  const isOutstation = trip.service === 'outstation'
  if (isOutstation && !trip.outstation) throw ApiError.validation({ outstation: 'Choose one way or round trip.' })
  const startsAt = startOf(trip.scheduledFor, now)
  const days = isOutstation ? roundTripDays(trip.outstation, startsAt) : null

  const areas = await db.taxiZone.findMany({ where: { isActive: true, city: { isActive: true } } })
  const zones = areas.filter((area) => !area.isAirport)
  const zone = zones.find((candidate) => covers(candidate, trip.pickup))
  if (!zone) throw ApiError.conflict('We are not available at this pickup yet.', 'NOT_AVAILABLE_HERE')
  const isInCity = (place: Point) => zones.some((other) => other.cityId === zone.cityId && covers(other, place))
  if (isOutstation && isInCity(trip.drop)) {
    throw ApiError.conflict('This trip stays in your city. Book a normal ride.', 'NOT_OUTSTATION')
  }
  if (!isOutstation && ![trip.drop, ...trip.stops].every(isInCity)) {
    throw ApiError.conflict('This place is outside the city. Book an outstation trip.', 'OUTSIDE_CITY')
  }

  const airportPaise = areas
    .filter((area) => area.isAirport && (covers(area, trip.pickup) || covers(area, trip.drop)))
    .reduce((sum, area) => sum + area.airportFeePaise, 0)

  const route = await roadThrough([trip.pickup, ...trip.stops, trip.drop])
  const km = route.meters / 1000
  if (isOutstation && zone.maxOutstationKm && km > zone.maxOutstationKm) {
    throw ApiError.conflict(`Outstation trips from here can be up to ${zone.maxOutstationKm} km.`, 'TOO_FAR')
  }

  const service = trip.service === 'parcel' ? 'parcel' : 'ride'
  const [vehicles, fares, slots] = await Promise.all([
    db.taxiVehicleType.findMany({
      where: { isActive: true, services: { has: service } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.taxiFare.findMany({
      where: { isActive: true, service, cityId: zone.cityId, OR: [{ zoneId: zone.id }, { zoneId: null }] },
    }),
    db.taxiSurgeSlot.findMany({ where: { isActive: true, zoneIds: { has: zone.id } } }),
  ])

  const people = (isOutstation && trip.outstation?.passengers) || 0
  const price = (vehicle: TaxiVehicleType): Priced[] => {
    if (vehicle.seats && vehicle.seats < people) return []
    const own = fares.filter((fare) => fare.vehicleTypeId === vehicle.id)
    const saved = own.find((fare) => fare.zoneId) ?? own[0]
    if (!saved) return [] // A vehicle without a fare here is not offered.
    const rule = fareRuleSchema.parse(saved.rule)
    if (isOutstation) {
      const fare = outstationFare(rule, km, days, airportPaise)
      // An outstation trip can have its own commission. The ride keeps the one it was booked with.
      const commission = rule.outstation?.commission ?? rule.commission
      return fare ? [{ vehicle, rule: { ...rule, commission }, fare }] : []
    }
    const plain = rideFare(rule, km, route.minutes)
    if (!plain) return []
    const slot = surgeSlotAt(slots, zone.id, vehicle.id, startsAt)
    const surgePaise = surgeFor(plain.totalPaise, rule, slot, zone.isSurgeOn)
    return [{ vehicle, rule, fare: rideFare(rule, km, route.minutes, { surgePaise, goodsPaise, airportPaise })! }]
  }
  return { zoneId: zone.id, route, startsAt, days, vehicles: vehicles.flatMap(price) }
}

export async function quote(customerId: string, trip: QuoteRide): Promise<RideQuote> {
  const [{ route, vehicles, zoneId }, promo, settings, modes] = await Promise.all([
    priceTrip(trip),
    trip.promoCode ? findPromo(customerId, trip.promoCode) : null,
    getSettings(),
    getPaymentModes(),
  ])
  const etaOf = await nearestByVehicle(trip.service === 'parcel' ? 'parcel' : 'ride', vehicles.map(({ vehicle }) => vehicle), trip.pickup)
  const discountFor = (vehicleTypeId: string, farePaise: number) => promo?.discountFor({ zoneId, vehicleTypeId, farePaise }) ?? 0
  if (promo && !vehicles.some(({ vehicle, fare }) => discountFor(vehicle.id, fare.totalPaise) > 0)) {
    throw ApiError.validation({ promoCode: 'This code is not valid for this trip.' })
  }
  return {
    distanceMeters: route.meters,
    durationMinutes: route.minutes,
    polyline: route.polyline,
    vehicles: vehicles.map(({ vehicle, rule, fare }) => ({
      ...nearOf(vehicle, rule.description, etaOf(vehicle)),
      fare,
      discountPaise: discountFor(vehicle.id, fare.totalPaise),
      // Without the ways the admin switched off, so the app does not offer them.
      paymentMethods: rule.paymentMethods.filter((method) => isChoiceOn(modes, method)),
      // A code and an own price are not used together.
      priceRange: promo ? null : priceRangeFor(fare.totalPaise, settings.ownPrice),
    })),
  }
}
