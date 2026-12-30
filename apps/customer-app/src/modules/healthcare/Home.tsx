/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { doctorSchema, offerKindNames, offerKinds, offerSchema, placeSchema, specialties, specialtyNames } from '@shared/contracts/healthcare'
import type { DoctorDto, OfferDto, OfferKind, PlaceDto, Specialty } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { experienceOf, ratingOf, searchQuery, showMinutes } from './model'
import { Chip, Chips, Emergency, Failed, Header, IconButton, Loading, Notice, Photo, Press, SearchBox, Words, box, icons, text } from './parts'
import { useHealthcare } from './store'

const doctorList = z.array(doctorSchema)
const placeList = z.array(placeSchema)
const offerList = z.array(offerSchema)
const homeKinds = offerKinds.filter((kind) => kind !== 'checkup')
const photo = { borderRadius: 16, height: 64, width: 64 } as const

const distance = ({ distanceKm }: PlaceDto) => (distanceKm === null ? '' : `${distanceKm} km`)

export function DoctorCard({ doctor, online = false }: { doctor: DoctorDto; online?: boolean }) {
  const fee = online ? doctor.onlineFeePaise : doctor.feePaise
  const { open } = useHealthcare()
  return (
    <Press accessibilityLabel={`${doctor.name}, ${doctor.specialties.map((one) => specialtyNames[one]).join(', ')}`} onPress={() => open({ id: doctor.id, name: 'doctor', online })} style={box.card}>
      <View style={box.row}>
        <Photo style={photo} uri={doctor.photo} />
        <View style={box.fill}>
          <Words style={text.strong}>{doctor.name}</Words>
          <Words>{doctor.specialties.map((one) => specialtyNames[one]).join(', ')}</Words>
          <Words style={text.small}>{doctor.qualification} · {experienceOf(doctor.experienceYears)}</Words>
        </View>
      </View>
      <Words style={text.small}>{[doctor.place.name, doctor.place.area || doctor.place.city, distance(doctor.place)].filter(Boolean).join(' · ')}</Words>
      <View style={box.between}>
        <Words style={text.strong}>{fee ? rupees(fee) : 'Free'}</Words>
        <Words style={text.small}>{doctor.place.isTakingBookings ? ratingOf(doctor) : 'No bookings now'}</Words>
      </View>
    </Press>
  )
}

function PlaceCard({ place }: { place: PlaceDto }) {
  const { open } = useHealthcare()
  return (
    <Press accessibilityLabel={place.name} onPress={() => open({ id: place.id, name: 'place' })} style={box.card}>
      <View style={box.row}>
        <Photo icon={icons.store} style={photo} uri={place.photos[0] ?? ''} />
        <View style={box.fill}>
          <Words style={text.strong}>{place.name}</Words>
          <Words>{[place.kind === 'hospital' ? 'Hospital' : 'Clinic', place.area || place.city, distance(place)].filter(Boolean).join(' · ')}</Words>
          <Words style={text.small}>{place.specialties.map((one) => specialtyNames[one]).join(', ')}</Words>
        </View>
      </View>
    </Press>
  )
}

function OfferCard({ offer }: { offer: OfferDto }) {
  const { open } = useHealthcare()
  return (
    <Press accessibilityLabel={`${offer.name}, ${offer.place.name}`} onPress={() => open({ id: offer.id, name: 'offer' })} style={box.card}>
      <Words style={text.strong}>{offer.name}</Words>
      <Words>{offer.kind === 'checkup' ? `${offer.tests.length} ${offer.tests.length === 1 ? 'test' : 'tests'}: ${offer.tests.slice(0, 4).join(', ')}${offer.tests.length > 4 ? '…' : ''}` : `${offerKindNames[offer.kind]} · ${showMinutes(offer.minutes)}`}</Words>
      <Words style={text.small}>{[offer.place.name, offer.place.area || offer.place.city, distance(offer.place)].filter(Boolean).join(' · ')}</Words>
      <View style={box.between}>
        <Words style={text.strong}>{rupees(offer.pricePaise)}</Words>
        <Words style={text.small}>{ratingOf(offer)}</Words>
      </View>
    </Press>
  )
}

const labels = { doctors: 'Doctors', online: 'Online', home: 'Care at home', checkup: 'Check-ups', clinic: 'Clinics', hospital: 'Hospitals' }
type Part = keyof typeof labels
const nothing: { doctors: DoctorDto[]; places: PlaceDto[]; offers: OfferDto[] } = { doctors: [], offers: [], places: [] }

/** Emergency numbers first, then doctors, clinics and hospitals near the customer. */
export function Home() {
  const { features, user, open, onClose } = useHealthcare()
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [specialty, setSpecialty] = useState<Specialty>()
  const [kind, setKind] = useState<OfferKind>()
  const [part, setPart] = useState<Part>('doctors')
  const { place } = user

  // Asks only after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 400)
    return () => clearTimeout(timer)
  }, [typed])

  const isOffer = part === 'home' || part === 'checkup'
  const query = searchQuery({ place, search, specialty: isOffer ? undefined : specialty })
  const load = useCallback(async () => {
    const more = query ? `${query}&` : '?'
    if (part === 'doctors') return { ...nothing, doctors: await api(`/healthcare/doctors${query}`, doctorList) }
    if (part === 'online') return { ...nothing, doctors: await api(`/healthcare/doctors${more}online=true`, doctorList) }
    if (part === 'checkup') return { ...nothing, offers: await api(`/healthcare/offers${more}mode=checkup`, offerList) }
    if (part === 'home') return { ...nothing, offers: await api(`/healthcare/offers${more}mode=home${kind ? `&kind=${kind}` : ''}`, offerList) }
    return { ...nothing, places: await api(`/healthcare/places${more}kind=${part}`, placeList) }
  }, [kind, part, query])
  const parts = (Object.keys(labels) as Part[]).filter((one) => one !== 'online' || features.onlineConsultation || features.chat)
  const { data, error, isLoading, reload } = useLoad(load)

  return (
    <>
      <Header onBack={onClose} right={<><IconButton icon={icons.receipt} label="My appointments" onPress={() => open({ name: 'appointments' })} />{features.records && <IconButton icon={require('../../images/document.png')} label="My medical records" onPress={() => open({ name: 'records' })} />}</>} title="Healthcare" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl onRefresh={() => void reload()} refreshing={false} />}>
        <Emergency onAmbulances={() => open({ name: 'ambulances' })} />
        <SearchBox editable label="Search a doctor, clinic, service or specialty" onChange={setTyped} value={typed} />
        <Chips>
          {parts.map((one) => <Chip key={one} label={labels[one]} on={part === one} onPress={() => setPart(one)} />)}
        </Chips>
        {!isOffer && (
          <Chips>
            <Chip label="All" on={!specialty} onPress={() => setSpecialty(undefined)} />
            {specialties.map((one) => <Chip key={one} label={specialtyNames[one]} on={one === specialty} onPress={() => setSpecialty(one)} />)}
          </Chips>
        )}
        {part === 'home' && (
          <Chips>
            <Chip label="All" on={!kind} onPress={() => setKind(undefined)} />
            {homeKinds.map((one) => <Chip key={one} label={offerKindNames[one]} on={one === kind} onPress={() => setKind(one)} />)}
          </Chips>
        )}
        {isLoading ? <Loading />
        : !data ? <Failed error={error ?? ''} onRetry={() => void reload()} />
        : data.doctors.length + data.places.length + data.offers.length === 0 ? <Notice body={place ? 'Try something else, or another place on the home page.' : 'Try another search.'} title={part === 'online' ? 'Nothing found' : 'Nothing found nearby'} />
        : (
          <>
            {data.doctors.map((doctor) => <DoctorCard doctor={doctor} key={doctor.id} online={part === 'online'} />)}
            {data.offers.map((offer) => <OfferCard key={offer.id} offer={offer} />)}
            {data.places.map((one) => <PlaceCard key={one.id} place={one} />)}
          </>
        )}
      </ScrollView>
    </>
  )
}
