import type { DriverStep, Place, RideDto } from '@shared/contracts/mobility'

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
        ? { title: 'Collect the cash', body: isParcel ? 'The parcel is delivered.' : 'The trip is finished.' }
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

/** Opens the way in Google Maps, or in the browser when it is not installed. */
export const wayTo = ({ latitude, longitude }: Place) =>
  `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`
export const targetOf = (ride: RideDto) =>
  ride.status === 'accepted' || ride.status === 'arriving' ? ride.pickup : ride.drop

/** Whole seconds until an offer ends. */
export const secondsLeft = (expiresAt: string, now: number) =>
  Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000))
