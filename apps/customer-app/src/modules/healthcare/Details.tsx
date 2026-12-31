import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { doctorSchema, isCall, isOnline, modeNames, offerKindNames, offerModeOf, offerSchema, placePageSchema, reviewSchema, slotListSchema } from '@shared/contracts/healthcare'
import type { OnlineMode, PlaceDto } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'
import { DoctorCard } from './cards'
import { byDayPart, dateOf, experienceOf, nextDays, ratingOf, showDay, showMinutes, showTime, showWhen } from './model'
import { Button, Chip, Chips, Face, Failed, Footer, Header, IconButton, Loading, Photo, TextLink, Words, box, call, color, icons, openMap, shade, text } from './parts'
import { useHealthcare } from './store'

const reviewList = z.array(reviewSchema)
/** The days that are shown. The server says when a day is too far ahead. */
const DAYS = 30

const FACE = 116
/** A page that opens with a photo, and its words on a sheet over the edge of it. */
function Top({ photo, face, title, line, rating, facts = [], children }: { photo: string; /** Of a doctor: stands at the right, over the edge of the photo. */ face?: string; title: string; line: string; rating?: string; facts?: [icon: number, words: string][]; children: ReactNode }) {
  const { back } = useHealthcare()
  const { top } = useSafeAreaInsets()
  return (
    <View style={box.page}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {photo ? <Photo style={[styles.cover, { height: 220 + top }]} uri={photo} /> : (
          <View style={[styles.cover, styles.blue, { height: 190 + top, paddingTop: top }]}>
            {face === undefined && <Icon size={64} source={icons.shield} tint={color.white} />}
          </View>
        )}
        <View style={styles.sheet}>
          {face !== undefined && <View style={styles.face}><Face photo={face} size={FACE} /></View>}
          <View style={[styles.names, face !== undefined && styles.besideFace]}>
            <Label accessibilityRole="header" adjustsFontSizeToFit={false} numberOfLines={4} style={styles.title}>{title}</Label>
            <Words>{line}</Words>
            {!!rating && <View style={styles.rating}><Words style={text.small}>{rating}</Words></View>}
          </View>
          {facts.length > 0 && (
            <View style={styles.facts}>
              {facts.map(([icon, words]) => <View key={words} style={styles.fact}><Icon size={20} source={icon} tint={color.brand} /><Words style={styles.factText}>{words}</Words></View>)}
            </View>
          )}
          {children}
        </View>
      </ScrollView>
      <View style={[styles.back, { top: top + 18 }]}><IconButton icon={icons.arrow} label="Back" onPress={back} /></View>
    </View>
  )
}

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
  const { back, features, nameOf, open } = useHealthcare()
  const { picker, startAt, today } = useTimes(`/healthcare/doctors/${id}`)
  const [chosen, setChosen] = useState<'clinic' | OnlineMode>()
  const { data: doctor, error, reload } = useLoad(useCallback(() => api(`/healthcare/doctors/${id}`, doctorSchema), [id]))
  if (!doctor) return <><Header onBack={back} title="Doctor" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const modes = ['clinic', ...doctor.onlineModes.filter((one) => isCall(one) || features.chat)] as const
  const mode = chosen ?? (startOnline ? modes.find(isOnline) : undefined) ?? 'clinic'
  const fee = isOnline(mode) ? doctor.onlineFeePaise : doctor.feePaise
  /** Shown, but it cannot be booked yet: this server has no calls. */
  const isSoon = mode !== 'clinic' && isCall(mode) && !features.onlineConsultation
  return (
    <>
      <Top
        facts={[[icons.work, experienceOf(doctor.experienceYears)], [icons.wallet, fee ? `${rupees(fee)} fee` : 'Free'], [icons.shield, 'Registration checked']]}
        face={doctor.photo}
        line={[doctor.specialties.map(nameOf).join(', '), doctor.qualification].filter(Boolean).join('\n')}
        photo={doctor.banner || (doctor.place.photos[0] ?? '')}
        rating={doctor.ratingCount > 0 ? ratingOf(doctor) : ''}
        title={doctor.name}
      >
        {doctor.about !== '' && <Words>{doctor.about}</Words>}
        {doctor.languages.length > 0 && <Words>Speaks {doctor.languages.join(', ')}</Words>}
        <Words style={text.small}>Registration {doctor.registrationNumber}, {doctor.council}</Words>
        <Where onOpen={() => open({ id: doctor.place.id, name: 'place' })} place={doctor.place} />
        {modes.length > 1 && (
          <>
            <Words style={text.strong}>How do you want to consult?</Words>
            <Chips>{modes.map((one) => <Chip key={one} label={modeNames[one]} on={one === mode} onPress={() => setChosen(one)} />)}</Chips>
          </>
        )}
        {isSoon ? <View style={box.card}><Words style={text.strong}>{modeNames[mode]}: coming soon</Words><Words>It cannot be booked yet. You can book a visit at the clinic now.</Words></View> : picker}
        <Feedback path={`/healthcare/doctors/${id}`} />
      </Top>
      <Footer problem="">
        <Button
          disabled={isSoon || !startAt}
          label={isSoon ? 'Coming soon' : startAt ? `Continue: ${showWhen(startAt, today)}` : `Choose a time${fee ? ` · ${rupees(fee)}` : ''}`}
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
      <Top
        facts={[[icons.clock, showMinutes(offer.minutes)], [icons.wallet, rupees(offer.pricePaise)], ...(offer.tests.length ? [[icons.check, `${offer.tests.length} ${offer.tests.length === 1 ? 'test' : 'tests'}`] as [number, string]] : [])]}
        line={offerKindNames[offer.kind]}
        photo={offer.place.photos[0] ?? ''}
        rating={offer.ratingCount > 0 ? ratingOf(offer) : ''}
        title={offer.name}
      >
        {offer.about !== '' && <Words>{offer.about}</Words>}
        {offer.registrationNumber !== '' && <Words style={text.small}>Registration {offer.registrationNumber}, {offer.council}</Words>}
        {offer.tests.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Tests in this package ({offer.tests.length})</Words>
            {offer.tests.map((test) => <View key={test} style={box.row}><Icon size={14} source={icons.check} tint={color.brand} /><Words>{test}</Words></View>)}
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
      </Top>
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
  if (!data) return <><Header onBack={back} title="Clinic" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { doctors, place } = data
  return (
    <Top
      line={[place.area, place.city].filter(Boolean).join(', ')}
      photo={place.photos[0] ?? ''}
      title={place.name}
    >
      {place.about !== '' && <Words>{place.about}</Words>}
      {place.photos.length > 1 && (
        <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
          {place.photos.slice(1).map((uri) => <Photo key={uri} style={styles.wide} uri={uri} />)}
        </ScrollView>
      )}
      <Where place={place} />
      {doctors.length > 0 && <Words style={text.strong}>Doctors</Words>}
      {doctors.map((doctor) => <DoctorCard doctor={doctor} key={doctor.id} />)}
    </Top>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  cover: { width: '100%' },
  blue: { ...shade('linear-gradient(150deg, #0B47B8 0%, #1660E8 55%, #5A9BFF 100%)'), alignItems: 'center', backgroundColor: color.brand, justifyContent: 'center', paddingBottom: 24 },
  face: { borderColor: color.white, borderRadius: FACE, borderWidth: 4, position: 'absolute', right: 16, top: -72, zIndex: 1 },
  // The picture reaches this far down beside the name.
  besideFace: { minHeight: 44, paddingRight: FACE + 14 },
  sheet: { backgroundColor: '#F5F8FE', borderTopLeftRadius: 28, borderTopRightRadius: 28, flexGrow: 1, gap: 16, marginTop: -28, padding: 16, paddingTop: 22 },
  back: { left: 16, position: 'absolute' },
  names: { gap: 4 },
  title: { color: color.text, fontSize: 24, fontWeight: '700', lineHeight: 29 },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  facts: { flexDirection: 'row', gap: 10 },
  fact: { alignItems: 'center', backgroundColor: color.white, borderRadius: 18, boxShadow: '0px 6px 18px #0B47B814', flex: 1, gap: 7, paddingHorizontal: 6, paddingVertical: 14 },
  factText: { color: color.text, fontSize: 12, fontWeight: '600', lineHeight: 16, textAlign: 'center' },
  wide: { borderRadius: 18, height: 130, width: 210 },
  part: { gap: 8 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
