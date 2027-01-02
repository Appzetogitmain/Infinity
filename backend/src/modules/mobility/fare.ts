import type { Charge, FareLines, FareRule, PriceRange, TaxiSettings } from '@contracts/mobility'

/**
 * The money rules of a ride, without database or clock, so the quote, the booking and the final bill cannot differ.
 * The rules follow the team's existing taxi product. Everything is whole paise.
 */
const TIME_ZONE = 'Asia/Kolkata'
const RUPEE = 100
const MINUTE = 60_000
const DAY_MINUTES = 1440
const WEEK_MINUTES = 7 * DAY_MINUTES

const share = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)
const chargeOn = (paise: number, charge: Charge) =>
  charge.type === 'percent' ? share(paise, charge.bps) : charge.paise

type Rates = Pick<FareRule, 'basePaise' | 'includedKm' | 'perKmPaise' | 'perMinutePaise' | 'taxBps' | 'platformFee'>
type Extras = { surgePaise?: number; goodsPaise?: number; driverAllowancePaise?: number; airportPaise?: number }

/** The fare, or undefined when the rule charges nothing: such a ride must be refused. */
export function rideFare(rates: Rates, distanceKm: number, minutes: number, extras: Extras = {}): FareLines | undefined {
  const isWithinBase = rates.includedKm > 0 && distanceKm <= rates.includedKm
  const distancePaise = isWithinBase ? 0 : Math.round(Math.max(0, distanceKm - rates.includedKm) * rates.perKmPaise)
  const timePaise = isWithinBase ? 0 : Math.round(minutes * rates.perMinutePaise)
  const subtotal = rates.basePaise + distancePaise + timePaise
  if (subtotal <= 0) return undefined

  const taxPaise = share(subtotal, rates.taxBps)
  const platformFeePaise = chargeOn(subtotal, rates.platformFee)
  const exact = subtotal + taxPaise + platformFeePaise
  const rounded = Math.round(exact / RUPEE) * RUPEE
  const { surgePaise = 0, goodsPaise = 0, driverAllowancePaise = 0, airportPaise = 0 } = extras
  return {
    basePaise: rates.basePaise,
    distancePaise,
    timePaise,
    taxPaise,
    platformFeePaise,
    roundOffPaise: rounded - exact,
    surgePaise,
    goodsPaise,
    driverAllowancePaise,
    airportPaise,
    offeredPaise: 0,
    totalPaise: rounded + surgePaise + goodsPaise + driverAllowancePaise + airportPaise,
  }
}

/** One way is billed by distance. A round trip is billed both ways, with a minimum for each day away. */
export function outstationFare(rule: FareRule, distanceKm: number, roundTripDays: number | null, airportPaise = 0) {
  const rates = rule.outstation
  if (!rates) return undefined
  const days = roundTripDays ?? 0
  const billedKm = roundTripDays === null ? distanceKm : Math.max(2 * distanceKm, days * rates.minKmPerDay)
  return rideFare({ ...rates, perMinutePaise: 0, taxBps: rule.taxBps, platformFee: rule.platformFee }, billedKm, 0, {
    driverAllowancePaise: days * rates.driverPerDayPaise,
    airportPaise,
  })
}

/* ---------- The passenger's own price ---------- */

/** How far a passenger can move this fare, in whole rupees. Null when the price is fixed. */
export function priceRangeFor(farePaise: number, { isEnabled, lowerBps, higherBps, stepPaise }: TaxiSettings['ownPrice']): PriceRange | null {
  if (!isEnabled || farePaise <= 0) return null
  const lowest = Math.max(RUPEE, Math.ceil((farePaise - share(farePaise, lowerBps)) / RUPEE) * RUPEE)
  const highest = Math.floor((farePaise + share(farePaise, higherBps)) / RUPEE) * RUPEE
  const range = { minPaise: Math.min(lowest, farePaise), maxPaise: Math.max(highest, farePaise), stepPaise }
  return range.minPaise < range.maxPaise ? range : null
}

/** The fare at the price the passenger chose, or undefined when it is outside the range. Goods are not part of the choice. */
export function atOwnPrice(fare: FareLines, chosenPaise: number, settings: TaxiSettings['ownPrice']): FareLines | undefined {
  const normal = fare.totalPaise - fare.goodsPaise
  if (chosenPaise === normal) return fare
  const range = priceRangeFor(normal, settings)
  if (!range || chosenPaise < range.minPaise || chosenPaise > range.maxPaise) return undefined
  const offeredPaise = chosenPaise - normal
  return { ...fare, offeredPaise, totalPaise: fare.totalPaise + offeredPaise }
}

/* ---------- Surge ---------- */

const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function minuteOfWeek(at: Date) {
  const parts = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, value]))
  return weekdays.indexOf(parts.weekday!) * DAY_MINUTES + Number(parts.hour) * 60 + Number(parts.minute)
}
const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

export type SurgeSlot = {
  zoneIds: string[]
  vehicleTypeIds: string[]
  days: number[]
  startTime: string
  endTime: string
  bps: number
  isActive: boolean
}

/** The slot in force. If two overlap, the higher one is used, never both. */
export function surgeSlotAt<T extends SurgeSlot>(slots: T[], zoneId: string, vehicleTypeId: string, at: Date) {
  const now = minuteOfWeek(at)
  const isOn = (slot: T) => {
    const start = minuteOfDay(slot.startTime)
    const length = (minuteOfDay(slot.endTime) - start + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES
    // Counting from the start of the slot also covers slots that run past midnight or into the next week.
    return slot.days.some((day) => (now - (day * DAY_MINUTES + start) + WEEK_MINUTES) % WEEK_MINUTES < length)
  }
  return slots
    .filter((slot) => slot.isActive && slot.zoneIds.includes(zoneId))
    .filter((slot) => !slot.vehicleTypeIds.length || slot.vehicleTypeIds.includes(vehicleTypeId))
    .filter(isOn)
    .sort((a, b) => b.bps - a.bps)[0]
}

/** A slot is a share of the fare and replaces the flat surge of the zone. Whole rupees. */
export function surgeFor(farePaise: number, rule: FareRule, slot: SurgeSlot | undefined, isZoneSurgeOn: boolean) {
  if (slot) return Math.round(share(farePaise, slot.bps) / RUPEE) * RUPEE
  return isZoneSurgeOn ? rule.flatSurgePaise : 0
}

/* ---------- After booking ---------- */

/** Every started minute at the pickup after the free ones. A driver who comes before the booked time waits for free until then. */
export function waitingCharge(rule: FareRule, arrivedAt: Date | null, startedAt: Date, bookedFor = arrivedAt) {
  if (!arrivedAt) return 0
  const since = Math.max(arrivedAt.getTime(), bookedFor?.getTime() ?? 0)
  const waited = Math.max(0, Math.ceil((startedAt.getTime() - since) / MINUTE))
  return Math.max(0, waited - rule.freeWaitingMinutes) * rule.waitingPerMinutePaise
}

type Cancelled = { totalPaise: number; acceptedAt: Date | null; arrivedAt: Date | null }

/** What a passenger owes for cancelling before the trip starts. */
export function cancellationFee({ cancellation: policy }: FareRule, ride: Cancelled, at: Date) {
  if (!policy.isEnabled || !ride.acceptedAt) return 0
  if (at.getTime() - ride.acceptedAt.getTime() < policy.freeMinutes * MINUTE) return 0
  if (!policy.afterAccept && !(ride.arrivedAt && policy.afterReached)) return 0
  const fee = chargeOn(ride.totalPaise, policy.charge)
  return policy.maxPaise ? Math.min(fee, policy.maxPaise) : fee
}

/** What a promo code takes off. Whole rupees, and at least one rupee is left to pay. */
export function discountOn(farePaise: number, discount: Charge, maxDiscountPaise: number) {
  const wanted = chargeOn(farePaise, discount)
  const limited = Math.min(wanted, maxDiscountPaise || wanted, farePaise - RUPEE)
  return Math.max(0, Math.floor(limited / RUPEE) * RUPEE)
}

type Bill = {
  /** The fare with waiting time and an agreed extra. The driver earns this, less the commission. */
  earnedPaise: number
  /** Part of what is earned. No commission is taken on it. */
  surgePaise: number
  tipPaise: number
  /** Belongs to the platform: insurance and a cancellation fee of an earlier ride. */
  platformOnlyPaise: number
  /** Paid by the platform, not by the driver. */
  discountPaise: number
}

/**
 * Who gets what. The parts always add up to the bill. The platform's part is below zero when a discount is larger.
 * With cash the driver already holds the whole bill, so their balance changes by driverPaise - totalPaise.
 */
export function splitFare(rule: FareRule, { earnedPaise, surgePaise, tipPaise, platformOnlyPaise, discountPaise }: Bill) {
  const commissionable = Math.max(0, earnedPaise - surgePaise)
  const commissionPaise = Math.min(commissionable, chargeOn(commissionable, rule.commission))
  const driverPaise = earnedPaise - commissionPaise + tipPaise
  const totalPaise = earnedPaise + tipPaise + platformOnlyPaise - discountPaise
  return { totalPaise, commissionPaise, driverPaise, platformPaise: totalPaise - driverPaise }
}
