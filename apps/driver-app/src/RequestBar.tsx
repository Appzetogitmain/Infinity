import { Pressable, StyleSheet, View } from 'react-native'
import type { RideOfferDto } from '@shared/contracts/mobility'
import type { Delivery } from './delivery/model'
import { distance, rupees } from './format'
import { icons } from './modules/mobility/icons'
import { secondsLeft } from './modules/mobility/model'
import { useNow } from './parts'
import { Icon, Label, color } from './ui'

/** Requests that the driver made small. They stay in sight with the pay and the time left, and a tap opens them. */
export function RequestBar({
  offers,
  deliveries,
  onOpen,
}: {
  offers: RideOfferDto[]
  deliveries: Delivery[]
  onOpen: () => void
}) {
  const now = useNow()
  const open = offers.filter(({ expiresAt }) => secondsLeft(expiresAt, now) > 0)
  const count = open.length + deliveries.length
  const ride = open[0]
  const pay = ride?.driverPaise ?? deliveries[0]?.payPaise
  if (pay === undefined) return null

  const kind = ride && ride.service !== 'parcel' ? 'ride' : 'delivery'
  const title = count > 1 ? `${count} new requests` : `New ${kind}`
  const pickup = ride ? `, pickup ${distance(ride.metersToPickup)} away` : ''
  return (
    <Pressable
      accessibilityHint="Opens it"
      accessibilityLabel={`${title}. You earn ${rupees(pay)}${pickup}`}
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [styles.bar, pressed && styles.pressed]}
    >
      <Label style={styles.pay}>{rupees(pay)}</Label>
      <View style={styles.fill}>
        <Label style={styles.title}>{title}</Label>
        <Label style={styles.muted}>{ride ? `Pickup ${distance(ride.metersToPickup)} away` : deliveries[0]?.store.name}</Label>
      </View>
      {ride && (
        <View style={styles.time}>
          <Label style={styles.timeText}>{secondsLeft(ride.expiresAt, now)} s</Label>
        </View>
      )}
      <View style={styles.up}>
        <Icon size={20} source={icons.back} tint={color.text} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  bar: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderColor: color.yellow,
    borderRadius: 18,
    borderWidth: 1.4,
    flexDirection: 'row',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pay: { color: color.text, fontSize: 22, fontWeight: '700' },
  title: { color: color.text, fontSize: 15, fontWeight: '600' },
  muted: { color: color.textMuted, fontSize: 13 },
  time: { backgroundColor: color.night, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 5 },
  timeText: { color: color.yellow, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '600' },
  up: { transform: [{ rotate: '180deg' }] },
})
