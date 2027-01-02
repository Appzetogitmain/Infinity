import type { RideDto, RideOfferDto } from '@shared/contracts/mobility'
import { JobCard } from '../../JobCard'
import { distance, rupees, showDate } from '../../format'
import { useSettled } from '../../parts'
import { useAction } from '../../useLoad'
import { secondsLeft, serviceNames, specialsOf } from './model'
import { acceptOffer, askMore, refuseOffer } from './useRides'

/** A ride or parcel the driver can take now. */
export function RideOffer({
  offer,
  now,
  above,
  isSmall,
  onSmall,
  onAccepted,
  onChanged,
}: {
  offer: RideOfferDto
  now: number
  /** The cards above this one. When one of them goes, this one moves. */
  above: string
  isSmall: boolean
  onSmall: (isSmall: boolean) => void
  onAccepted: (ride: RideDto) => void
  onChanged: () => Promise<void>
}) {
  const { askedPaise, bidChoicesPaise, rideId } = offer
  const { busy, error, run } = useAction()
  const isSettled = useSettled(above)
  const change = (action: () => Promise<unknown>) => {
    if (!isSettled) return
    void run(async () => {
      await action()
      await onChanged()
    })
  }
  const notes = specialsOf(offer)
  if (offer.scheduledFor !== null) notes.unshift(`Pickup ${showDate(offer.scheduledFor)}`)
  if (askedPaise !== null) notes.push(`You asked for ${rupees(askedPaise)} more. The customer decides now`)
  const isCash = offer.paymentMethod === 'cash'

  return (
    <JobCard
      busy={busy}
      error={error}
      isSmall={isSmall}
      kind={`${serviceNames[offer.service]}, ${offer.vehicle}`}
      left={secondsLeft(offer.expiresAt, now)}
      more={askedPaise === null ? { choices: bidChoicesPaise, onAsk: (paise) => change(() => askMore(rideId, paise)) } : undefined}
      note={notes.join(' · ')}
      onAccept={askedPaise === null ? () => isSettled && void run(async () => onAccepted(await acceptOffer(rideId))) : undefined}
      onReject={() => change(() => refuseOffer(rideId))}
      onSmall={onSmall}
      payPaise={offer.driverPaise}
      pays={isCash ? `Collect ${rupees(offer.totalPaise)} cash` : `${rupees(offer.totalPaise)} online after the trip`}
      stops={[
        { address: offer.pickup.address, far: distance(offer.metersToPickup) },
        ...offer.stops.map(({ address }) => ({ address })),
        { address: offer.drop.address, far: distance(offer.distanceMeters) },
      ]}
      trip={`${distance(offer.distanceMeters)}${offer.durationMinutes ? `, ${offer.durationMinutes} min` : ''}`}
    />
  )
}
