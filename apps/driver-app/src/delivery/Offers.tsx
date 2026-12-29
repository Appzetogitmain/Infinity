/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { distance, rupees } from '../format'
import { icons } from '../modules/mobility/icons'
import { Problem } from '../parts'
import { Appear, Button, Icon, Label, color } from '../ui'
import { useAction } from '../useLoad'
import { Items } from './Items'
import { askedAgo, cashDue, itemCount, metersBetween, names, ringKey } from './model'
import type { Delivery, Spot } from './model'
import type { Deliveries } from './useDelivery'

const bag = require('../images/bag.png') as number
const pin = require('../images/pin.png') as number
const pinLine = require('../images/pin-line.png') as number

/** Delivery requests of all businesses, the longest waiting first. */
export function DeliveryOffers({
  deliveries,
  from,
}: {
  deliveries: Deliveries
  /** Where the driver is. */ from: Spot | undefined
}) {
  return deliveries.offers.map((offer, i) => (
    <Appear key={ringKey(offer)}>
      {i > 0 && <View style={styles.between} />}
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
  const { label } = names[offer.business]
  const { location } = offer.store
  const count = itemCount(offer)
  const cash = cashDue(offer)
  const toStore = from && location ? metersBetween(from, location) : undefined
  const toCustomer = offer.distanceKm * 1000
  const see = () => {
    setIsOpen(!isOpen)
    deliveries.silence([offer]) // the driver is looking at it
  }
  return (
    <View style={styles.offer}>
      <View style={styles.head}>
        <View style={styles.bag}>
          <Icon size={28} source={bag} tint="#E9A800" />
        </View>
        <View style={styles.fill}>
          <Label accessibilityRole="header" style={styles.title}>
            {offer.task?.leg === 'pickup' ? 'New Laundry Pickup' : 'New Delivery Order'}
          </Label>
          <Label style={styles.muted}>
            {label} · {cash ? `Collect ${rupees(cash)} cash` : offer.task ? 'No cash to take' : 'Paid online'}
          </Label>
        </View>
        <Waiting since={offer.askedAt} />
      </View>

      <View style={styles.strip}>
        <View accessible style={styles.earn}>
          <Label style={styles.money}>{rupees(offer.payPaise)}</Label>
          <Label style={styles.small}>you earn</Label>
        </View>
        <View style={styles.divider} />
        <View accessibilityLabel="Whole distance" accessible style={styles.cell}>
          <Icon size={20} source={pinLine} tint={color.text} />
          <Label style={styles.fact}>{distance((toStore ?? 0) + toCustomer)}</Label>
        </View>
        <View style={styles.divider} />
        <Pressable
          accessibilityLabel={isOpen ? 'Hide items' : 'See items'}
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          onPress={see}
          style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
        >
          <Icon size={20} source={icons.package} tint={color.text} />
          <Label style={styles.fact}>
            {count} {count === 1 ? 'item' : 'items'}
          </Label>
          <View style={isOpen && styles.turned}>
            <Icon size={14} source={icons.back} tint={color.textMuted} />
          </View>
        </Pressable>
      </View>
      {isOpen && <Items delivery={offer} />}

      <View>
        <Place address={offer.store.address} away={toStore} hasNext kind="Pickup" name={offer.store.name} />
        {/* The customer's name is told after the order is accepted. */}
        <Place address={offer.dropAddress} away={toCustomer} kind="Drop" name={offer.task?.leg === 'pickup' ? offer.customer.name : 'Customer'} />
      </View>

      <Problem text={error} />
      <View style={styles.buttons}>
        <Pressable
          accessibilityLabel="Reject"
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => deliveries.skip(offer)}
          style={({ pressed }) => [styles.reject, (pressed || busy) && styles.pressed]}
        >
          <Label style={styles.rejectText}>Reject</Label>
        </Pressable>
        <View style={styles.accept}>
          <Button busy={busy} icon={null} label="Accept Order" onPress={() => void run(() => deliveries.accept(offer))} />
        </View>
      </View>
    </View>
  )
}

/** The time this request has been open, counting up. */
function Waiting({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <View style={styles.waiting}>
      <Icon size={17} source={icons.clock} tint={color.text} />
      <Label style={styles.fact}>{askedAgo(since, now)}</Label>
    </View>
  )
}

/** Where to pick up or where to drop, and how far that part of the way is. */
function Place({
  kind,
  name,
  address,
  away,
  hasNext = false,
}: {
  kind: 'Pickup' | 'Drop'
  name: string
  address: string
  away: number | undefined
  hasNext?: boolean
}) {
  const tint = kind === 'Pickup' ? color.success : color.error
  return (
    <View accessible style={styles.place}>
      <View style={styles.rail}>
        <Icon size={24} source={pin} tint={tint} />
        {hasNext && <View style={styles.join} />}
      </View>
      <View style={[styles.fill, hasNext && styles.apart]}>
        <Label style={[styles.kind, { color: tint }]}>{kind}</Label>
        <Label style={styles.name}>{name}</Label>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.muted}>
          {address}
        </Text>
      </View>
      {away !== undefined && (
        <View style={styles.away}>
          <Label style={styles.awayText}>{distance(away)}</Label>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  offer: { gap: 12 },
  between: { backgroundColor: color.line, height: 1, marginBottom: 14 },

  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  bag: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 14, height: 48, justifyContent: 'center', width: 48 },
  title: { color: color.text, fontSize: 17, fontWeight: '700' },
  muted: { color: color.textMuted, fontSize: 13 },
  waiting: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },

  strip: {
    alignItems: 'center',
    backgroundColor: `${color.yellow}17`,
    borderRadius: 16,
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  earn: { alignItems: 'center', flex: 1 },
  money: { color: color.text, fontSize: 25, fontWeight: '800' },
  small: { color: color.textMuted, fontSize: 11 },
  cell: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 44 },
  fact: { color: color.text, flexShrink: 1, fontSize: 14.5, fontWeight: '600' },
  turned: { transform: [{ rotate: '180deg' }] },
  divider: { backgroundColor: color.line, height: 30, width: 1 },

  place: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: 24 },
  join: { borderColor: '#BDB7A6', borderLeftWidth: 1.5, borderStyle: 'dashed', flex: 1, marginVertical: 3, width: 1.5 },
  apart: { paddingBottom: 12 },
  kind: { fontSize: 13, fontWeight: '600' },
  name: { color: color.text, fontSize: 16.5, fontWeight: '700' },
  away: { alignSelf: 'center', backgroundColor: color.page, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  awayText: { color: color.textMuted, fontSize: 12.5, fontWeight: '600' },

  buttons: { flexDirection: 'row', gap: 12 },
  reject: {
    alignItems: 'center',
    backgroundColor: `${color.error}12`,
    borderRadius: 18,
    flex: 1,
    height: 56,
    justifyContent: 'center',
  },
  rejectText: { color: color.error, fontSize: 16.5, fontWeight: '700' },
  accept: { flex: 1.8 },
})
