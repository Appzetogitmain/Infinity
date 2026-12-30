import { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView } from 'react-native'
import { doctorSchema, offerKindNames, offerKinds, offerSchema, placeSchema } from '@shared/contracts/healthcare'
import type { DoctorDto, OfferDto, OfferKind, PlaceDto, Specialty } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { DoctorCard, OfferCard, PlaceCard } from './cards'
import { searchQuery } from './model'
import type { ListId } from './model'
import { Chip, Chips, Failed, Header, Loading, Notice, SearchBox, box } from './parts'
import { useHealthcare } from './store'

export const doctorList = z.array(doctorSchema)
export const placeList = z.array(placeSchema)
export const offerList = z.array(offerSchema)
const homeKinds = offerKinds.filter((kind) => kind !== 'checkup')
const nothing: { doctors: DoctorDto[]; places: PlaceDto[]; offers: OfferDto[] } = { doctors: [], offers: [], places: [] }

/** Everything of one kind near the customer, with a search. `only`: the lists of a tab. Without it, all of them. */
export function BrowsePage({ list, startSpecialty, only, onBack }: { list: ListId; startSpecialty?: Specialty | undefined; only?: readonly ListId[]; onBack?: () => void }) {
  const { back, home, lists, user } = useHealthcare()
  const [part, setPart] = useState(list)
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [specialty, setSpecialty] = useState(startSpecialty)
  const [kind, setKind] = useState<OfferKind>()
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
  const { data, error, isLoading, reload } = useLoad(load)
  // A list that a banner opened shows too, also when its tile is hidden.
  const parts = home.services.flatMap(({ id, name }) => (id === part || (lists.some((one) => one === id) && (!only || only.some((one) => one === id))) ? [{ id: id as ListId, name }] : []))

  return (
    <>
      <Header onBack={onBack ?? back} title={parts.find(({ id }) => id === part)?.name ?? home.title} />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl onRefresh={() => void reload()} refreshing={false} />}>
        <SearchBox editable label={home.searchHint} onChange={setTyped} value={typed} />
        {parts.length > 1 && (
          <Chips>
            {parts.map(({ id, name }) => <Chip key={id} label={name} on={part === id} onPress={() => setPart(id)} />)}
          </Chips>
        )}
        {!isOffer && (
          <Chips>
            <Chip label="All" on={!specialty} onPress={() => setSpecialty(undefined)} />
            {home.specialties.filter(({ id, isShown }) => isShown || id === specialty).map(({ id, name }) => <Chip key={id} label={name} on={id === specialty} onPress={() => setSpecialty(id)} />)}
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
