import { useCallback } from 'react'
import { View } from 'react-native'
import { tripSchema } from '@shared/contracts/pet-care/transport'
import { z } from 'zod'
import { api } from '../../api'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { AskTrip } from './TransportForm'
import { Trip } from './TransportTrip'
import { tripWords } from './TransportWords'
import type { FeatureProps } from './features'
import { showTime } from './model'
import { Body, Btn, Failed, Header, Loading, Notice, Press, SectionHead, StatusPill, Words, box, text } from './parts'

type Route = { name: 'ask' } | { name: 'trip'; id: string }
const tripsSchema = z.array(tripSchema)

/** Pet transport: the own trips, asking for a new one, and one trip with its map and codes. */
export function TransportPages(props: FeatureProps) {
  const { startId, user, onBack, onChanged } = props
  const { pages, open, back, reset } = usePages<Route>()
  const load = useCallback(() => (startId ? Promise.resolve([]) : api('/pet-care/trips', tripsSchema)), [startId])
  const { data: trips, error, reload } = useLoad(load, startId ? 0 : 15_000)
  const changed = () => Promise.all([reload(), onChanged()])
  const again = () => reset({ name: 'ask' })
  const show = (id: string, close: () => void) => <Trip id={id} onAgain={again} onBack={close} onChanged={changed} user={user} />

  return (
    <Stack
      back={back}
      first={() => startId ? show(startId, onBack) : (
        <>
          <Header onBack={onBack} title="Pet transport" />
          {!trips ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
            <Body>
              <View style={box.card}>
                <Words style={text.strong}>A vehicle that is made ready for pets</Words>
                <Words>Our team checks every vehicle. The driver checks the crate and the fresh air before your pet goes in, and you follow the trip on the map.</Words>
                <Btn label="Ask for a trip" onPress={() => open({ name: 'ask' })} />
              </View>
              {trips.length === 0 ? <Notice body="Your trips are listed here." title="No trips yet" /> : <SectionHead title="Your trips" />}
              {trips.map(({ drop, id, pet, startsAt, status }) => (
                <Press accessibilityLabel={`Trip for ${pet.name}, ${tripWords[status].label}`} accessibilityRole="button" key={id} onPress={() => open({ id, name: 'trip' })} style={box.card}>
                  <View style={box.between}>
                    <Words style={[text.strong, box.fill]}>{pet.name} to {drop.label || drop.city}</Words>
                    <StatusPill label={tripWords[status].label} tone={tripWords[status].tone} />
                  </View>
                  <Words>{showTime(startsAt)}</Words>
                </Press>
              ))}
            </Body>
          )}
        </>
      )}
      onClose={onBack}
      pages={pages}
      show={(page) => page.name === 'trip' ? show(page.id, back) : (
        <AskTrip {...props} onBack={back} onDone={async (id) => {
          await changed()
          reset({ id, name: 'trip' })
        }} />
      )}
    />
  )
}
