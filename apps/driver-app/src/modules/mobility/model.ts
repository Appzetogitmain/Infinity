import type { DriverStep, Place, RideDto, RideOfferDto } from '@shared/contracts/mobility'

/** What a driver reads and does during a trip. No screens here. */
export const serviceNames: Record<RideDto['service'], string> = {
  outstation: 'Outstation',
  parcel: 'Parcel',
  ride: 'Ride',
}

export const isOver = ({ status }: RideDto) => status === 'completed' || status === 'cancelled'
/** The customer chose to pay online and has not paid yet. */
export const isUnpaid = (ride: RideDto) => ride.status === 'completed' && ride.paymentStatus === 'pending'

/** What the driver reads at the top of a trip. */
export function describe(ride: RideDto): { title: string; body: string } {
  const isParcel = ride.service === 'parcel'
  const name = ride.customer.name || 'the customer'
  switch (ride.status) {
    case 'accepted':
      return { title: 'Go to the pickup', body: isParcel ? 'Collect the parcel there.' : `Pick up ${name}.` }
    case 'arriving':
      return { title: `Meet ${name}`, body: 'Ask for the 4-digit start code.' }
    case 'started':
      return { title: isParcel ? 'Bring the parcel' : 'Drive to the drop', body: ride.drop.address }
    case 'arrived':
      return isParcel
        ? { title: 'Hand over the parcel', body: 'Ask the receiver for the delivery code.' }
        : { title: 'You are at the drop', body: 'End the trip when everyone is out.' }
    case 'completed':
      if (isUnpaid(ride)) return { title: 'Waiting for the payment', body: 'The customer pays online now.' }
      return ride.paymentMethod === 'cash'
        ? { title: isParcel ? 'Parcel delivered' : 'Trip finished', body: 'You have the cash.' }
        : { title: 'Paid online', body: 'Your share is in your balance.' }
    case 'cancelled':
      return { title: 'Trip cancelled', body: ride.cancelReason || 'You do not have to do anything.' }
    default:
      return { title: serviceNames[ride.service], body: '' }
  }
}

/** The one thing to do next, or null when the trip is over. */
export function nextStep(ride: RideDto): { to: DriverStep['to']; label: string; needsCode: boolean } | null {
  const isParcel = ride.service === 'parcel'
  switch (ride.status) {
    case 'accepted':
      return { label: 'I am at the pickup', needsCode: false, to: 'arriving' }
    case 'arriving':
      return { label: 'Start the trip', needsCode: true, to: 'started' }
    case 'started':
      return { label: 'I am at the drop', needsCode: false, to: 'arrived' }
    case 'arrived':
      return { label: isParcel ? 'Parcel delivered' : 'End the trip', needsCode: isParcel, to: 'completed' }
    default:
      return null
  }
}

/** The parts of a trip, and how many of them are done. */
export const tripParts = ['To pickup', 'At pickup', 'On the way', 'At the drop']
export const partsDone = ({ status }: Pick<RideDto, 'status'>) =>
  ({ accepted: 1, arriving: 2, started: 3, arrived: 4, completed: 4 })[status as string] ?? 0

type Spot = Pick<Place, 'latitude' | 'longitude'>
const spot = ({ latitude, longitude }: Spot) => `${latitude},${longitude}`
/** Opens the way in Google Maps, or in the browser when it is not installed. A bike gets the way for two wheels. */
export const wayTo = (kind: RideDto['vehicleKind'], target: Spot, stops: Spot[] = []) =>
  `https://www.google.com/maps/dir/?api=1&destination=${spot(target)}&travelmode=${kind === 'bike' ? 'two-wheeler' : 'driving'}${
    stops.length ? `&waypoints=${encodeURIComponent(stops.map(spot).join('|'))}` : ''
  }`
export const targetOf = (ride: RideDto) =>
  ride.status === 'accepted' || ride.status === 'arriving' ? ride.pickup : ride.drop

/** Whole seconds until an offer ends. */
export const secondsLeft = (expiresAt: string, now: number) =>
  Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000))

/** A driver with time to spare can still think about a ride that starts later. */
export const isLater = ({ scheduledFor, createdAt }: { scheduledFor: string; createdAt: string }) =>
  new Date(scheduledFor).getTime() - new Date(createdAt).getTime() > 10 * 60_000

/** What makes a ride different from a normal one, for the driver to know before accepting. */
export function specialsOf({ outstation, parcel, stops }: Pick<RideOfferDto, 'outstation' | 'parcel' | 'stops'>) {
  const list: string[] = []
  if (stops.length) list.push(stops.length === 1 ? '1 stop on the way' : `${stops.length} stops on the way`)
  if (outstation) {
    list.push(outstation.returnAt ? `Round trip, ${outstation.days} ${outstation.days === 1 ? 'day' : 'days'}` : 'One way, you come back alone')
    list.push(outstation.passengers === 1 ? '1 person' : `${outstation.passengers} people`)
  }
  if (parcel) {
    list.push([parcel.goods, parcel.weight].filter(Boolean).join(', '))
    if (parcel.payer === 'receiver') list.push('The receiver pays')
  }
  return list
}

/** Random and in the shape the server wants. It only has to differ from the other messages. */
export const newId = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
