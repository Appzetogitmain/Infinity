import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rideSchema } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Icon, Label, color } from '../../ui'
import { StreetMap } from './StreetMap'
import { cityCentre } from './Places'
import { locate } from './location'
import type { Point } from './map'
import { describe, shortName } from './model'
import { IconButton, Row, box, icons, text } from './parts'
import { useTaxi } from './store'
import type { Route } from './store'
import { useLoad } from './useLoad'

const nearbySchema = z.array(z.object({ latitude: z.number(), longitude: z.number(), vehicle: z.string() }))
export const vehicleIcon = (vehicle: string) =>
  /bike|bicycle|scooter|motor/i.test(vehicle) ? icons.bike : /auto/i.test(vehicle) ? icons.auto : icons.car

const services: { title: string; icon: number; page: Route }[] = [
  { icon: icons.car, page: { name: 'book', service: 'ride' }, title: 'Ride' },
  { icon: icons.parcel, page: { name: 'book', service: 'parcel' }, title: 'Parcel' },
  { icon: icons.route, page: { name: 'book', service: 'outstation' }, title: 'Outstation' },
  { icon: icons.key, page: { name: 'rent' }, title: 'Rent a car' },
]
const links: { title: string; body: string; icon: number; page: Route }[] = [
  { body: 'Rides, parcels and rentals', icon: icons.history, page: { name: 'trips' }, title: 'My trips' },
  { body: 'Add money and see refunds', icon: icons.wallet, page: { name: 'wallet' }, title: 'My balance' },
  { body: 'People we call in an emergency', icon: icons.sos, page: { name: 'safety' }, title: 'Safety' },
  { body: 'Both of you get a reward', icon: icons.gift, page: { name: 'invite' }, title: 'Invite a friend' },
  { body: 'Write to our team', icon: icons.help, page: { name: 'help' }, title: 'Help' },
]

const fetchCurrent = () => api('/mobility/rides/current', rideSchema.nullable())

/** The map around the customer, the services and the last places. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { onClose, open, places, recent } = useTaxi()
  const { top, bottom } = useSafeAreaInsets()
  const [here, setHere] = useState<Point>()
  useEffect(() => {
    // Without the location the city shows, and the customer types the pickup.
    void locate().then(setHere, () => {})
  }, [])
  const around = here ?? cityCentre
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
      <StreetMap
        fit={[around]}
        key={here ? 'here' : 'city'}
        markers={here && [{ ...here, id: 'me', kind: 'pickup' }]}
        style={styles.map}
      >
        {isInFront && <Around at={around} />}
        <View style={[styles.back, { top: top + 10 }]}>
          <IconButton icon={icons.chevron} label="Back" onPress={onClose} style={styles.backButton} />
        </View>
      </StreetMap>
      <View style={[box.content, styles.panel]}>
        {isInFront && <Current />}
        <Pressable
          accessibilityRole="button"
          onPress={() => open({ name: 'book', service: 'ride' })}
          style={({ pressed }) => [styles.where, pressed && styles.pressed]}
        >
          <Icon size={22} source={icons.search} tint={color.purple} />
          <Label style={text.title}>Where to?</Label>
        </Pressable>
        <View style={styles.services}>
          {services.map(({ title, icon, page }) => (
            <Pressable accessibilityRole="button" key={title} onPress={() => open(page)} style={({ pressed }) => [styles.service, pressed && styles.pressed]}>
              <Icon size={30} source={icon} tint={color.purple} />
              <Label style={styles.serviceName}>{title}</Label>
            </Pressable>
          ))}
        </View>
        {places.map((place) => (
          <Row
            body={place.address}
            icon={place.label === 'Home' ? icons.house : icons.work}
            key={place.label}
            onPress={() => open({ drop: place, name: 'book', service: 'ride' })}
            title={place.label}
          />
        ))}
        {recent.slice(0, 3).map((place) => (
          <Row
            body={place.address}
            icon={icons.history}
            key={place.address}
            onPress={() => open({ drop: place, name: 'book', service: 'ride' })}
            title={shortName(place.address)}
          />
        ))}
        <Label style={text.strong}>More</Label>
        {links.map(({ page, ...link }) => (
          <Row key={link.title} onPress={() => open(page)} {...link} />
        ))}
      </View>
    </ScrollView>
  )
}

/** How many free drivers are near. */
function Around({ at: { latitude, longitude } }: { at: Point }) {
  const load = useCallback(
    () => api(`/mobility/nearby?latitude=${latitude}&longitude=${longitude}`, nearbySchema),
    [latitude, longitude]
  )
  const { data } = useLoad(load, 30_000)
  if (!data) return null
  return (
    <View style={styles.around}>
      <Label style={text.strong}>
        {data.length === 0 ? 'No free driver near you right now' : `${data.length} ${data.length === 1 ? 'driver' : 'drivers'} near you`}
      </Label>
    </View>
  )
}

/** The ride that is going on, or the one that is still to be paid. */
function Current() {
  const { open } = useTaxi()
  const { data } = useLoad(fetchCurrent, 15_000)
  if (!data) return null
  return <Row icon={vehicleIcon(data.vehicle)} on onPress={() => open({ id: data.id, name: 'ride' })} {...describe(data)} />
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  map: { height: 300 },
  back: { left: 12, position: 'absolute' },
  backButton: { backgroundColor: color.white, boxShadow: '0px 2px 6px #00001A33', transform: [{ rotate: '90deg' }] },
  around: {
    alignSelf: 'center',
    backgroundColor: color.white,
    borderRadius: 16,
    bottom: 34,
    boxShadow: '0px 2px 6px #00001A33',
    paddingHorizontal: 14,
    paddingVertical: 6,
    position: 'absolute',
  },
  panel: { backgroundColor: color.page, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -22 },
  where: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.purple,
    borderRadius: 18,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 10,
    minHeight: 58,
    paddingHorizontal: 16,
  },
  services: { flexDirection: 'row', gap: 10 },
  service: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    gap: 6,
    paddingHorizontal: 4,
    paddingVertical: 14,
  },
  serviceName: { color: color.text, fontSize: 12.5, fontWeight: '700' },
})
