import { Camera, Map, Marker, UserLocation } from '@maplibre/maplibre-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { rupees } from '../../kit/format'
import { Icon, Label } from '../../ui'
import { useVenues } from './Browse'
import { viewOf } from './model'
import { box, Failed, Header, icons, Loading, Notice, Photo, Press, text, v, Words } from './parts'
import { useFitness } from './store'

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'

/** The gyms and studios near the customer on a map. A pin shows its card, and the card opens the gym. */
export function VenueMap() {
  const { back, open } = useFitness()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useVenues()
  const [chosenId, setChosenId] = useState('')
  if (!data?.length) {
    return (
      <>
        <Header onBack={back} title="Near you" />
        {data ? <Notice title="No gyms found here" /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const { latitude, longitude, zoom } = viewOf(data.map(({ location }) => location))
  const chosen = data.find(({ id }) => id === chosenId) ?? data[0]!
  return (
    <>
      <Header onBack={back} title="Near you" />
      <View style={styles.map}>
        <Map androidView="texture" compass={false} logo={false} mapStyle={MAP_STYLE} style={StyleSheet.absoluteFill} touchPitch={false} touchRotate={false}>
          <Camera initialViewState={{ center: [longitude, latitude], zoom }} />
          <UserLocation />
          {data.map((venue) => {
            const isOn = venue.id === chosen.id
            return (
              <Marker id={venue.id} key={venue.id} lngLat={[venue.location.longitude, venue.location.latitude]}>
                <Press accessibilityLabel={venue.name} hitSlop={6} onPress={() => setChosenId(venue.id)} style={[styles.pin, isOn && styles.pinOn]}>
                  <Icon size={18} source={icons.dumbbell} tint={isOn ? v.lime : v.white} />
                </Press>
              </Marker>
            )
          })}
        </Map>
        <Press accessibilityLabel={`Open ${chosen.name}`} onPress={() => open({ id: chosen.id, name: 'venue' })} style={[box.card, styles.card, { bottom: bottom + 16 }]}>
          <View style={box.row}>
            <Photo style={styles.photo} uri={chosen.image} />
            <View style={box.fill}>
              <Label adjustsFontSizeToFit={false} style={text.strong}>{chosen.name}</Label>
              <Words>{[chosen.area || chosen.city, chosen.distanceKm === null ? '' : `${chosen.distanceKm} km`].filter(Boolean).join(' · ')}</Words>
              {chosen.fromPaise !== null && <Label style={text.strong}>{rupees(Math.round(chosen.fromPaise / 100) * 100)}/month</Label>}
            </View>
          </View>
        </Press>
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  map: { flex: 1, overflow: 'hidden' },
  pin: { alignItems: 'center', backgroundColor: v.teal, borderColor: v.white, borderRadius: 18, borderWidth: 2, height: 36, justifyContent: 'center', width: 36 },
  pinOn: { backgroundColor: v.deep, borderRadius: 23, height: 46, width: 46 },
  card: { left: 16, position: 'absolute', right: 16 },
  photo: { borderRadius: 14, height: 64, width: 84 },
})
