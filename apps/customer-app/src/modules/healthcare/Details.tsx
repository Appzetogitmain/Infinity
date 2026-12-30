import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { doctorSchema, isCall, isOnline, modeNames, offerKindNames, offerModeOf, offerSchema, placePageSchema, reviewSchema, slotListSchema, specialtyNames } from '@shared/contracts/healthcare'
import type { OnlineMode, PlaceDto } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { DoctorCard } from './Home'
import { byDayPart, dateOf, experienceOf, nextDays, ratingOf, showDay, showMinutes, showTime, showWhen } from './model'
import { Button, Chip, Chips, Failed, Footer, Header, IconButton, Loading, Photo, TextLink, Words, box, call, icons, openMap, text } from './parts'
import { useHealthcare } from './store'

const reviewList = z.array(reviewSchema)
/** The days that are shown. The server says when a day is too far ahead. */
const DAYS = 30

const Where = ({ place, onOpen }: { place: PlaceDto; onOpen?: (() => void) | undefined }) => (
  <View style={box.card}>
    <View style={box.between}>
      <View style={box.fill}>
        <Words style={text.strong}>{place.name}</Words>
        <Words>{[place.addressLine, place.area, place.city, place.pincode].filter(Boolean).join(', ')}</Words>
      </View>
      <IconButton icon={icons.phone} label={`Call ${place.name}`} onPress={() => call(`+91${place.phone}`)} />
    </View>
    <TextLink label="Show on the map" onPress={() => openMap(place.location)} />
    {onOpen && <TextLink label="All doctors here" onPress={onOpen} />}
  </View>
)

/** The free times of a doctor or a service, day by day. `path` is the one it belongs to. */
function useTimes(path: string) {
  const [today] = useState(() => dateOf(Date.now()))
  const [date, setDate] = useState(today)
  const [startAt, setStartAt] = useState('')
  const times = useLoad(useCallback(() => api(`${path}/slots?date=${date}`, slotListSchema), [path, date]))
  const picker = (
    <>
      <Words style={text.strong}>Choose a day</Words>
      <Chips>
        {nextDays(today, DAYS).map((day) => (
          <Chip key={day} label={showDay(day, today)} on={day === date} onPress={() => { setDate(day); setStartAt('') }} />
        ))}
      </Chips>
      {times.isLoading ? <Loading />
      : !times.data ? <Failed error={times.error ?? ''} onRetry={() => void times.reload()} />
      : times.data.slots.length === 0 ? <Words>{times.data.emptyReason}</Words>
      : byDayPart(times.data.slots).map(([name, slots]) => (
        <View key={name} style={styles.part}>
          <Words style={text.small}>{name}</Words>
          <View style={styles.times}>
            {slots.map((slot) => <Chip key={slot.startAt} label={showTime(slot.startAt)} on={slot.startAt === startAt} onPress={() => setStartAt(slot.startAt)} />)}
          </View>
        </View>
      ))}
    </>
  )
  return { picker, startAt, today }
}

function Feedback({ path }: { path: string }) {
  const { data = [] } = useLoad(useCallback(() => api(`${path}/reviews`, reviewList), [path]))
  const said = data.filter(({ comment }) => comment).slice(0, 10)
  if (!said.length) return null
  return (
    <View style={box.card}>
      <Words style={text.strong}>Feedback</Words>
      {said.map((review) => <Words key={review.id}>{'★'.repeat(review.rating)} {review.customerName} {review.comment}</Words>)}
    </View>
  )
}

export function DoctorPage({ id, startOnline }: { id: string; startOnline: boolean }) {
  const { back, features, open } = useHealthcare()
  const { picker, startAt, today } = useTimes(`/healthcare/doctors/${id}`)
  const [chosen, setChosen] = useState<'clinic' | OnlineMode>()
  const { data: doctor, error, reload } = useLoad(useCallback(() => api(`/healthcare/doctors/${id}`, doctorSchema), [id]))
  if (!doctor) return <><Header onBack={back} title="Doctor" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const modes = ['clinic', ...doctor.onlineModes.filter((one) => (isCall(one) ? features.onlineConsultation : features.chat))] as const
  const mode = chosen ?? (startOnline ? modes.find(isOnline) : undefined) ?? 'clinic'
  const fee = isOnline(mode) ? doctor.onlineFeePaise : doctor.feePaise
  return (
    <>
      <Header onBack={back} title={doctor.name} />
      <ScrollView contentContainerStyle={box.content}>
        <View style={box.card}>
          <View style={box.row}>
            <Photo style={styles.photo} uri={doctor.photo} />
            <View style={box.fill}>
              <Words style={text.strong}>{doctor.specialties.map((one) => specialtyNames[one]).join(', ')}</Words>
              <Words>{doctor.qualification}</Words>
              <Words>{experienceOf(doctor.experienceYears)}</Words>
              <Words>{ratingOf(doctor)}</Words>
            </View>
          </View>
          {doctor.about !== '' && <Words>{doctor.about}</Words>}
          {doctor.languages.length > 0 && <Words>Speaks {doctor.languages.join(', ')}</Words>}
          <Words style={text.small}>Registration {doctor.registrationNumber}, {doctor.council}</Words>
        </View>
        <Where onOpen={() => open({ id: doctor.place.id, name: 'place' })} place={doctor.place} />
        {modes.length > 1 && (
          <>
            <Words style={text.strong}>How do you want to consult?</Words>
            <Chips>{modes.map((one) => <Chip key={one} label={modeNames[one]} on={one === mode} onPress={() => setChosen(one)} />)}</Chips>
          </>
        )}
        {picker}
        <Feedback path={`/healthcare/doctors/${id}`} />
      </ScrollView>
      <Footer problem="">
        <Button
          disabled={!startAt}
          label={startAt ? `Continue: ${showWhen(startAt, today)}` : `Choose a time${fee ? ` · ${rupees(fee)}` : ''}`}
          onPress={() => open({ item: { doctor, mode }, name: 'book', startAt })}
        />
      </Footer>
    </>
  )
}

/** Care at home or a check-up package. */
export function OfferPage({ id }: { id: string }) {
  const { back, open } = useHealthcare()
  const path = `/healthcare/offers/${id}`
  const { picker, startAt, today } = useTimes(path)
  const { data: offer, error, reload } = useLoad(useCallback(() => api(path, offerSchema), [path]))
  if (!offer) return <><Header onBack={back} title="Service" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  return (
    <>
      <Header onBack={back} title={offer.name} />
      <ScrollView contentContainerStyle={box.content}>
        <View style={box.card}>
          <Words style={text.strong}>{offerKindNames[offer.kind]}</Words>
          <Words>{rupees(offer.pricePaise)} · {showMinutes(offer.minutes)} · {ratingOf(offer)}</Words>
          {offer.about !== '' && <Words>{offer.about}</Words>}
          {offer.registrationNumber !== '' && <Words style={text.small}>Registration {offer.registrationNumber}, {offer.council}</Words>}
        </View>
        {offer.tests.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Tests in this package ({offer.tests.length})</Words>
            {offer.tests.map((test) => <Words key={test}>• {test}</Words>)}
          </View>
        )}
        {offer.preparation !== '' && (
          <View style={box.card}>
            <Words style={text.strong}>Before you come</Words>
            <Words>{offer.preparation}</Words>
          </View>
        )}
        <Where onOpen={undefined} place={offer.place} />
        {picker}
        <Feedback path={path} />
      </ScrollView>
      <Footer problem="">
        <Button
          disabled={!startAt}
          label={startAt ? `Continue: ${showWhen(startAt, today)}` : `Choose a time · ${rupees(offer.pricePaise)}`}
          onPress={() => open({ item: { mode: offerModeOf(offer.kind), offer }, name: 'book', startAt })}
        />
      </Footer>
    </>
  )
}

export function PlacePage({ id }: { id: string }) {
  const { back } = useHealthcare()
  const { data, error, reload } = useLoad(useCallback(() => api(`/healthcare/places/${id}`, placePageSchema), [id]))
  return (
    <>
      <Header onBack={back} title={data?.place.name ?? 'Clinic'} />
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <ScrollView contentContainerStyle={box.content}>
          {data.place.photos.length > 0 && (
            <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
              {data.place.photos.map((uri) => <Photo key={uri} style={styles.wide} uri={uri} />)}
            </ScrollView>
          )}
          <Where place={data.place} />
          {data.place.about !== '' && <Words>{data.place.about}</Words>}
          <Words style={text.strong}>Doctors</Words>
          {data.doctors.map((doctor) => <DoctorCard doctor={doctor} key={doctor.id} />)}
        </ScrollView>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  photo: { borderRadius: 20, height: 84, width: 84 },
  wide: { borderRadius: 18, height: 130, width: 210 },
  part: { gap: 8 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
