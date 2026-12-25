import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { distance, rupees } from '../format'
import { icons } from '../modules/mobility/icons'
import { Problem, SmallButton, Stop, styles as shared } from '../parts'
import { Appear, Button, Card, Label, color } from '../ui'
import { useAction } from '../useLoad'
import { Items } from './Items'
import { cashDue, itemCount, metersBetween, names, ringKey } from './model'
import type { Delivery, Spot } from './model'
import type { Deliveries } from './useDelivery'

/** Delivery requests of Food and Grocery, the longest waiting first. */
export function DeliveryOffers({
  deliveries,
  from,
}: {
  deliveries: Deliveries
  /** Where the driver is. */ from: Spot | undefined
}) {
  return deliveries.offers.map((offer) => (
    <Appear key={ringKey(offer)}>
      <Offer deliveries={deliveries} from={from} offer={offer} />
    </Appear>
  ))
}

function Offer({
  deliveries,
  offer,
  from,
}: {
  deliveries: Deliveries
  offer: Delivery
  from: Spot | undefined
}) {
  const { busy, error, run } = useAction()
  const [isOpen, setIsOpen] = useState(false)
  const { label, store } = names[offer.business]
  const { location } = offer.store
  const count = itemCount(offer)
  const cash = cashDue(offer)
  const see = () => {
    setIsOpen(!isOpen)
    deliveries.silence([offer]) // the driver is looking at it
  }
  return (
    <Card>
      <View style={shared.line}>
        <Label style={styles.kind}>{label} delivery</Label>
        <View style={styles.count}>
          <Label style={styles.countText}>
            {count} {count === 1 ? 'item' : 'items'}
          </Label>
        </View>
      </View>
      <View style={shared.line}>
        <View style={shared.fill}>
          <Label style={shared.muted}>You earn</Label>
          <Label style={shared.big}>{rupees(offer.payPaise)}</Label>
        </View>
        <View style={styles.pay}>
          <Label style={shared.muted}>{cash ? 'Cash to collect' : 'Paid online'}</Label>
          <Label style={shared.strong}>{rupees(offer.totalPaise)}</Label>
        </View>
      </View>
      <View>
        <Stop
          hasNext
          label={`${offer.store.name}${from && location ? `, ${distance(metersBetween(from, location))} away` : ''}`}
          place={offer.store.address}
        />
        <Stop
          isDrop
          label={`Customer, ${distance(offer.distanceKm * 1000)} from the ${store}`}
          place={offer.dropAddress}
        />
      </View>
      {isOpen && <Items delivery={offer} />}
      <Problem text={error} />
      <Button
        busy={busy}
        icon={icons.package}
        label="Accept"
        onPress={() => void run(() => deliveries.accept(offer))}
      />
      <View style={styles.buttons}>
        <SmallButton icon={icons.route} label={isOpen ? 'Hide items' : 'See items'} onPress={see} />
        <SmallButton
          disabled={busy}
          icon={icons.x}
          label="Skip"
          onPress={() => deliveries.skip(offer)}
        />
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  kind: { color: color.amber, flexShrink: 1, fontSize: 14, fontWeight: '600' },
  count: {
    backgroundColor: color.night,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  countText: { color: color.yellow, fontSize: 14, fontWeight: '600' },
  pay: {
    alignItems: 'flex-end',
    backgroundColor: color.tint,
    borderRadius: 14,
    flexShrink: 1,
    padding: 11,
  },
  buttons: { flexDirection: 'row', gap: 10 },
})
