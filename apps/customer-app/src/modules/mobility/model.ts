import type { FareLines, Place, PriceRange, RentalPackage, RentalState, RideDto, RideState } from '@shared/contracts/mobility'

/** Words, prices and times of rides. No screens here. */
export type Service = RideDto['service']

export const rupees = (paise: number) =>
  `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: paise % 100 ? 2 : 0,
  })}`

/** Whole paise from what was typed, or 0. */
export const toPaise = (text: string) => Math.max(0, Math.round(Number(text) * 100)) || 0

export const distance = (meters: number) =>
  meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`

export const duration = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const days = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')
const DAY = 86_400_000
const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

export function showDay(date: Date, now = new Date()) {
  const ahead = Math.round((dayStart(date) - dayStart(now)) / DAY)
  if (ahead === 0) return 'Today'
  if (ahead === 1) return 'Tomorrow'
  return `${days[date.getDay()]}, ${date.getDate()} ${months[date.getMonth()]}`
}
export const showTime = (date: Date) =>
  `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${date.getHours() < 12 ? 'am' : 'pm'}`
export const showDate = (value: string | Date, now = new Date()) => {
  const date = new Date(value)
  return `${showDay(date, now)}, ${showTime(date)}`
}

/** What a customer chooses to pay with. The balance is only taken after the ride, so the server knows it as online. */
export type PayWay = 'cash' | 'wallet' | 'online'
export const payWords: Record<PayWay, string> = { cash: 'Cash', online: 'UPI / Card', wallet: 'Wallet' }

const QUARTER = 15 * 60_000
/** The quarter hours of a day that are not before `earliest`. */
export function timesOf(day: Date, earliest: Date) {
  const start = dayStart(day)
  return Array.from({ length: 96 }, (_, i) => new Date(start + i * QUARTER)).filter((time) => time >= earliest)
}
/** The first quarter hour that is at least this many minutes away. */
export const soonest = (minutes: number, now = new Date()) =>
  new Date(Math.ceil((now.getTime() + minutes * 60_000) / QUARTER) * QUARTER)

export const serviceNames: Record<Service, string> = { outstation: 'Outstation', parcel: 'Parcel', ride: 'Ride' }

const live: readonly RideState[] = ['searching', 'accepted', 'arriving', 'started', 'arrived']
export const isLive = (status: RideState) => live.includes(status)
export const mustPay = (ride: RideDto) =>
  ride.status === 'completed' && ride.paymentMethod === 'online' && ride.paymentStatus === 'pending'

/** Nobody took the ride in time. One that a driver took and never started is not meant. */
export const isBusy = (ride: RideDto) => ride.status === 'cancelled' && ride.cancelledBy === 'system' && ride.driver === null

/** What the customer reads at the top of a ride. `minutes`: until the driver, or the drop, is reached. */
export function describe(ride: RideDto, minutes = 0): { title: string; body: string } {
  const isParcel = ride.service === 'parcel'
  const facts = [minutes > 0 ? `Arriving in ${duration(minutes)}` : '', `${distance(ride.distanceMeters)} trip`].filter(Boolean).join(' • ')
  switch (ride.status) {
    case 'scheduled':
      return { title: 'Booked for later', body: showDate(ride.scheduledFor) }
    case 'searching':
      return { title: 'Finding your driver', body: 'Please wait, it will not take long' }
    case 'accepted':
      return { title: 'Your driver is on the way!', body: facts }
    case 'arriving':
      return { title: 'Your driver has arrived', body: isParcel ? 'Share the start code when you hand over the parcel' : 'Share the start code with your driver' }
    case 'started':
      return { title: isParcel ? 'Your parcel is on its way' : 'You are on your trip', body: facts }
    case 'arrived':
      return isParcel
        ? { title: 'Your parcel has arrived', body: 'The receiver gives the delivery code' }
        : { title: 'You have reached your drop', body: 'Your driver will end the trip' }
    case 'completed':
      return mustPay(ride)
        ? { title: 'Payment due', body: `${rupees(ride.totalPaise)} is open` }
        : { title: isParcel ? 'Parcel delivered' : 'Ride completed', body: 'Thanks for riding with us' }
    case 'cancelled':
      return {
        title: isBusy(ride) ? 'Drivers are busy' : isParcel ? 'Parcel cancelled' : 'Ride cancelled',
        body: isBusy(ride)
          ? 'No driver accepted this in time. Nothing was charged.'
          : ride.cancelFeePaise > 0
            ? `A cancellation fee of ${rupees(ride.cancelFeePaise)} is added to your next ride.`
            : 'No payment was taken.',
      }
  }
}

/** A few letters of the address for the map. */
export const mapName = (address: string) => address.split(',').slice(0, 2).join(',').trim()

type Line = [name: string, paise: number]
export const linesOf = (fare: FareLines): Line[] => [
  ['Base fare', fare.basePaise],
  ['Distance', fare.distancePaise],
  ['Time', fare.timePaise],
  ['Tax', fare.taxPaise],
  ['Platform fee', fare.platformFeePaise],
  ['Rounding', fare.roundOffPaise],
  ['Busy time', fare.surgePaise],
  ['Weight', fare.goodsPaise],
  ["Driver's stay", fare.driverAllowancePaise],
  ['Airport fee', fare.airportPaise],
  ['Your own price', fare.offeredPaise],
]
/** Every line of the bill of a ride. They add up to its total. */
export const billOf = (ride: RideDto): Line[] => [
  ...linesOf(ride.fare),
  ['Waiting', ride.waitingPaise],
  ['Added by you', ride.boostPaise],
  [ride.insurance || 'Cover', ride.insurancePaise],
  ['Earlier cancellation', ride.duePaise],
  ['Tip', ride.tipPaise],
  ['Promo code', -ride.discountPaise],
]

/** The prices a customer can choose: steps around the normal one, and both ends. */
export function priceStops({ minPaise, maxPaise, stepPaise }: PriceRange, normalPaise: number) {
  const stops = new Set([minPaise, normalPaise, maxPaise])
  const step = Math.max(100, stepPaise)
  for (let paise = normalPaise - step; paise > minPaise; paise -= step) stops.add(paise)
  for (let paise = normalPaise + step; paise < maxPaise; paise += step) stops.add(paise)
  return [...stops].sort((a, b) => a - b)
}

/** Prices to offer when no driver comes. Half of the fare is the most the server allows, unless an admin changed it. */
export function boostChoices(farePaise: number, boostPaise: number) {
  const steps = [0.1, 0.2, 0.3, 0.5].map((part) => Math.floor((farePaise * part) / 500) * 500)
  return [...new Set(steps)].filter((paise) => paise > boostPaise)
}

export const rentalWords: Record<RentalState, string> = {
  cancelled: 'Cancelled',
  completed: 'Returned',
  confirmed: 'Confirmed',
  end_requested: 'Waiting for the store',
  handed_over: 'With you',
  pending: 'Waiting for the store',
}

/** A package kept longer costs its extra hours too. Every started hour counts, as on the server. */
export function rentalPrice({ hours, pricePaise, extraHourPaise }: RentalPackage, pickupAt: Date, returnAt: Date) {
  const extraHours = Math.max(0, Math.ceil((returnAt.getTime() - pickupAt.getTime()) / 3_600_000 - hours))
  return pricePaise + extraHours * extraHourPaise
}

/** The last places someone went to, without repeats. */
export function recentPlaces(places: Place[], max = 6) {
  const seen = new Set<string>()
  return places.filter(({ address }) => !seen.has(address) && seen.add(address)).slice(0, max)
}
/** A house number alone says nothing, so it keeps the part after it. */
export const shortName = (address: string) => {
  const first = address.split(',')[0]!.trim()
  return first.length < 6 ? mapName(address) : first
}
