import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { JobCard } from '../JobCard'
import { distance, rupees } from '../format'
import { icons } from '../modules/mobility/icons'
import { useSettled } from '../parts'
import { answerLeft } from '../requests'
import { Icon, Label, color } from '../ui'
import { useAction } from '../useLoad'
import { Items } from './Items'
import { askedAgo, cashDue, itemCount, metersBetween, names } from './model'
import type { Delivery, Spot } from './model'
import type { Deliveries } from './useDelivery'

/** A delivery request of any business. It has no end: after its seconds it can still be taken. */
export function DeliveryOffer({
  deliveries,
  offer,
  from,
  now,
  above,
  isSmall,
  onSmall,
}: {
  deliveries: Deliveries
  offer: Delivery
  /** Where the driver is. */
  from: Spot | undefined
  now: number
  /** The cards above this one. When one of them goes, this one moves. */
  above: string
  isSmall: boolean
  onSmall: (isSmall: boolean) => void
}) {
  const { busy, error, run } = useAction()
  const isSettled = useSettled(above)
  const [isOpen, setIsOpen] = useState(false)
  const { label } = names[offer.business]
  const { location } = offer.store
  const count = itemCount(offer)
  const cash = cashDue(offer)
  const toStore = from && location ? metersBetween(from, location) : undefined
  const toCustomer = offer.distanceKm * 1000
  const isLaundryPickup = offer.task?.leg === 'pickup'
  const see = () => {
    setIsOpen(!isOpen)
    deliveries.silence([offer]) // the driver is looking at it
  }
  // The customer's name is told after the order is accepted, so only the store or shop has one here.
  const start = { address: offer.store.address, ...(isLaundryPickup ? {} : { name: offer.store.name }), ...(toStore === undefined ? {} : { far: distance(toStore) }) }
  const end = { address: offer.dropAddress, ...(isLaundryPickup ? { name: offer.customer.name } : {}), far: distance(toCustomer) }
  return (
    <JobCard
      busy={busy}
      error={error}
      isSmall={isSmall}
      kind={isLaundryPickup ? 'Laundry pickup' : `${label} delivery`}
      left={answerLeft(offer.askedAt, now)}
      note={offer.task ? `${count} ${count === 1 ? 'bag' : 'bags'}${offer.note ? `. ${offer.note}` : ''}` : ''}
      onAccept={() => isSettled && void run(() => deliveries.accept(offer))}
      onReject={() => isSettled && deliveries.skip(offer)}
      onSmall={onSmall}
      payPaise={offer.payPaise}
      pays={cash ? `Collect ${rupees(cash)} cash` : offer.task ? 'No cash to take' : 'Paid online'}
      stops={[start, end]}
      trip={`${distance((toStore ?? 0) + toCustomer)} in all`}
      waited={askedAgo(offer.askedAt, now)}
    >
      {!offer.task && (
        <>
          <Pressable
            accessibilityLabel={isOpen ? 'Hide items' : 'See items'}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            hitSlop={{ bottom: 6, top: 6 }}
            onPress={see}
            style={({ pressed }) => [styles.items, pressed && styles.pressed]}
          >
            <Label style={styles.itemsText}>
              {count} {count === 1 ? 'item' : 'items'}
            </Label>
            <View style={isOpen && styles.turned}>
              <Icon size={16} source={icons.back} tint={color.textMuted} />
            </View>
          </Pressable>
          {isOpen && <Items delivery={offer} />}
        </>
      )}
    </JobCard>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  items: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 4, minHeight: 32 },
  itemsText: { color: color.text, fontSize: 14, fontWeight: '500' },
  turned: { transform: [{ rotate: '180deg' }] },
})
