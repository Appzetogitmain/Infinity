import { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { doctorSchema, placeSchema, specialties, specialtyNames } from '@shared/contracts/healthcare'
import type { DoctorDto, PlaceDto, Specialty } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { experienceOf, ratingOf, searchQuery } from './model'
import { Chip, Chips, Emergency, Failed, Header, IconButton, Loading, Notice, Photo, Press, SearchBox, Words, box, icons, text } from './parts'
import { useHealthcare } from './store'

const doctorList = z.array(doctorSchema)
const placeList = z.array(placeSchema)
const photo = { borderRadius: 16, height: 64, width: 64 } as const

const distance = ({ distanceKm }: PlaceDto) => (distanceKm === null ? '' : `${distanceKm} km`)

export function DoctorCard({ doctor }: { doctor: DoctorDto }) {
  const { open } = useHealthcare()
  return (
    <Press accessibilityLabel={`${doctor.name}, ${doctor.specialties.map((one) => specialtyNames[one]).join(', ')}`} onPress={() => open({ id: doctor.id, name: 'doctor' })} style={box.card}>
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
        <Words style={text.strong}>{doctor.feePaise ? rupees(doctor.feePaise) : 'Free'}</Words>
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

/** Emergency numbers first, then doctors, clinics and hospitals near the customer. */
export function Home() {
  const { user, open, onClose } = useHealthcare()
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [specialty, setSpecialty] = useState<Specialty>()
  const [part, setPart] = useState<'doctors' | 'clinic' | 'hospital'>('doctors')
  const { place } = user

  // Asks only after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 400)
    return () => clearTimeout(timer)
  }, [typed])

  const query = searchQuery({ place, search, specialty })
  const load = useCallback(async () => {
    if (part === 'doctors') return { doctors: await api(`/healthcare/doctors${query}`, doctorList), places: [] }
    return { doctors: [], places: await api(`/healthcare/places${query}${query ? '&' : '?'}kind=${part}`, placeList) }
  }, [part, query])
  const { data, error, isLoading, reload } = useLoad(load)

  return (
    <>
      <Header onBack={onClose} right={<IconButton icon={icons.receipt} label="My appointments" onPress={() => open({ name: 'appointments' })} />} title="Healthcare" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl onRefresh={() => void reload()} refreshing={false} />}>
        <Emergency />
        <SearchBox editable label="Search a doctor, clinic or specialty" onChange={setTyped} value={typed} />
        <Chips>
          <Chip label="Doctors" on={part === 'doctors'} onPress={() => setPart('doctors')} />
          <Chip label="Clinics" on={part === 'clinic'} onPress={() => setPart('clinic')} />
          <Chip label="Hospitals" on={part === 'hospital'} onPress={() => setPart('hospital')} />
        </Chips>
        <Chips>
          <Chip label="All" on={!specialty} onPress={() => setSpecialty(undefined)} />
          {specialties.map((one) => <Chip key={one} label={specialtyNames[one]} on={one === specialty} onPress={() => setSpecialty(one)} />)}
        </Chips>
        {isLoading ? <Loading />
        : !data ? <Failed error={error ?? ''} onRetry={() => void reload()} />
        : data.doctors.length + data.places.length === 0 ? <Notice body={place ? 'Try another specialty, or another place on the home page.' : 'Try another search.'} title="Nothing found nearby" />
        : (
          <>
            {data.doctors.map((doctor) => <DoctorCard doctor={doctor} key={doctor.id} />)}
            {data.places.map((one) => <PlaceCard key={one.id} place={one} />)}
          </>
        )}
      </ScrollView>
    </>
  )
}
