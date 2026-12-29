import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { doctorSchema, placePageSchema, reviewSchema, slotListSchema, specialtyNames } from '@shared/contracts/healthcare'
import type { PlaceDto } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { DoctorCard } from './Home'
import { byDayPart, dateOf, experienceOf, nextDays, ratingOf, showDay, showTime, showWhen } from './model'
import { Button, Chip, Chips, Failed, Footer, Header, IconButton, Loading, Photo, TextLink, Words, box, call, icons, openMap, text } from './parts'
import { useHealthcare } from './store'

const reviewList = z.array(reviewSchema)
/** The days that are shown. The server says when a day is too far ahead. */
const DAYS = 30

const Where = ({ place, onOpen }: { place: PlaceDto; onOpen?: () => void }) => (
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

export function DoctorPage({ id }: { id: string }) {
  const { back, open } = useHealthcare()
  const [today] = useState(() => dateOf(Date.now()))
  const [date, setDate] = useState(today)
  const [startAt, setStartAt] = useState('')
  const { data: doctor, error, reload } = useLoad(useCallback(() => api(`/healthcare/doctors/${id}`, doctorSchema), [id]))
  const times = useLoad(useCallback(() => api(`/healthcare/doctors/${id}/slots?date=${date}`, slotListSchema), [id, date]))
  const { data: reviews = [] } = useLoad(useCallback(() => api(`/healthcare/doctors/${id}/reviews`, reviewList), [id]))
  if (!doctor) return <><Header onBack={back} title="Doctor" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const said = reviews.filter(({ comment }) => comment).slice(0, 10)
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
        {said.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Feedback</Words>
            {said.map((review) => <Words key={review.id}>{'★'.repeat(review.rating)} {review.customerName} {review.comment}</Words>)}
          </View>
        )}
      </ScrollView>
      <Footer problem="">
        <Button
          disabled={!startAt}
          label={startAt ? `Continue: ${showWhen(startAt, today)}` : `Choose a time${doctor.feePaise ? ` · ${rupees(doctor.feePaise)}` : ''}`}
          onPress={() => open({ doctor, name: 'book', startAt })}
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
