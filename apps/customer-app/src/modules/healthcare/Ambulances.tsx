import { useCallback } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { ambulanceKindNames, ambulanceSchema } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { searchQuery } from './model'
import { Button, Emergency, Header, Loading, Words, box, call, text } from './parts'
import { useHealthcare } from './store'

const list = z.array(ambulanceSchema)

/** Phone numbers of ambulances nearby. 112 and 108 stay on top and need no internet; nothing is booked in the app. */
export function AmbulancesPage() {
  const { back, user } = useHealthcare()
  const query = searchQuery({ place: user.place, search: '', specialty: undefined })
  const { data, isLoading, reload } = useLoad(useCallback(() => api(`/healthcare/ambulances${query}`, list), [query]), 0, `healthcare-ambulances${query}`)
  return (
    <>
      <Header onBack={back} title="Ambulances" />
      <ScrollView contentContainerStyle={box.content} refreshControl={<RefreshControl onRefresh={() => void reload()} refreshing={false} />}>
        <Emergency />
        <Words>These ambulances belong to clinics and hospitals nearby. Call and tell them where you are. If nobody answers, call 108.</Words>
        {isLoading ? <Loading />
        : !data ? <Words>The list did not load. Do not wait for it: call 108 or 112.</Words>
        : data.length === 0 ? <Words>No ambulance of a clinic is listed near you. Call 108 or 112.</Words>
        : data.map((one) => (
          <View key={one.id} style={box.card}>
            <Words style={text.strong}>{ambulanceKindNames[one.kind]}</Words>
            <Words>{[one.placeName, one.area, one.distanceKm === null ? '' : `${one.distanceKm} km`].filter(Boolean).join(' · ')}</Words>
            <Words style={text.small}>{one.isDayAndNight ? 'Day and night' : one.isOpenNow ? 'Open now' : 'Closed now'}{one.fareNote ? ` · ${one.fareNote}` : ''}</Words>
            <Button label={`Call ${one.phone}`} onPress={() => call(`+91${one.phone}`)} tone={one.isOpenNow ? 'danger' : 'plain'} />
          </View>
        ))}
      </ScrollView>
    </>
  )
}
