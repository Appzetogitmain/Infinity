import type { FareLines, Place, RentalState, RideDto, RideState } from '@shared/contracts/mobility'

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

/** What the customer reads at the top of a ride. */
export function describe(ride: RideDto): { title: string; body: string } {
  const isParcel = ride.service === 'parcel'
  const name = ride.driver?.name || 'Your driver'
  switch (ride.status) {
    case 'scheduled':
      return { title: 'Booked for later', body: `${showDate(ride.scheduledFor)}. We look for a driver shortly before.` }
    case 'searching':
      return { title: 'Finding a driver', body: 'We are asking the drivers nearest to you.' }
    case 'accepted':
      return { title: `${name} is on the way`, body: isParcel ? 'Keep the parcel ready.' : 'Be at the pickup in a few minutes.' }
    case 'arriving':
      return { title: `${name} has arrived`, body: 'Give the start code to the driver.' }
    case 'started':
      return isParcel
        ? { title: 'Your parcel is on its way', body: 'The receiver needs the delivery code.' }
        : { title: 'On the way', body: `To ${ride.drop.address}` }
    case 'arrived':
      return { title: 'You have arrived', body: isParcel ? 'The receiver gives the delivery code.' : 'Your driver will end the ride.' }
    case 'completed':
      return mustPay(ride)
        ? { title: 'Pay for your ride', body: `${rupees(ride.totalPaise)} is open.` }
        : { title: isParcel ? 'Delivered' : 'Ride finished', body: 'Thank you for riding with us.' }
    case 'cancelled':
      return { title: 'Cancelled', body: ride.cancelReason || (ride.cancelledBy === 'customer' ? 'You cancelled this.' : 'No driver was found.') }
  }
}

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

/** The last places someone went to, without repeats. */
export function recentPlaces(places: Place[], max = 6) {
  const seen = new Set<string>()
  return places.filter(({ address }) => !seen.has(address) && seen.add(address)).slice(0, max)
}
export const shortName = (address: string) => address.split(',')[0]!.trim()
