import { useCallback, useDeferredValue, useState } from 'react'
import { Linking, ScrollView, StyleSheet, View } from 'react-native'
import { concernNames, concerns, providerSchema, serviceTypeNames, serviceTypes, speciesNames, workOf } from '@shared/contracts/pet-care'
import type { Concern, PetDto, ProviderDto, ServiceType, Species } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { locate } from '../../kit/location'
import { useLoad } from '../../kit/useLoad'
import type { Point } from '../../places'
import { Cover } from './Cover'
import { showKm } from './model'
import { Body, Btn, Chip, Failed, Header, Loading, Notice, Photo, Pick, Press, SearchBox, Stars, StatusPill, Words, box, icons, k, kindOf, text } from './parts'
import { whyOf } from './why'

const listSchema = z.array(providerSchema)
const queryOf = (values: Record<string, string | number | boolean | undefined>) =>
  Object.entries(values).filter(([, value]) => value !== undefined && value !== '').map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`).join('&')

const titles = {
  veterinary: { title: 'Vets and clinics', hint: 'Name of a vet, clinic or area' }, grooming: { title: 'Groomers', hint: 'Name of a salon or area' }, training: { title: 'Trainers', hint: 'Name of a trainer or area' },
}

const covers = {
  grooming: { about: 'At the salon or at your home', picture: 'grooming', title: 'Fresh, soft and happy' },
  training: { about: 'It starts with an assessment. Then you get a plan with lessons.', picture: 'training', title: 'Good habits, step by step' },
  veterinary: { about: 'Check-ups, vaccinations and advice from registered vets', picture: 'vet', title: 'In good hands' },
} as const
const ALL = 'all'

/** Vets, groomers or trainers, the nearest first. */
export function Find({ work, pets, petId, near, concern: first, onPetId, onBack, onOpen }: {
  work: keyof typeof titles
  /** Already picked when the page opens, such as vaccination. */
  concern?: Concern | undefined
  pets: PetDto[]
  /** Undefined for someone who only looks around: then partners for every animal are shown. */
  petId: string | undefined
  near: Point | undefined
  onPetId: (id: string) => void
  onBack: () => void
  onOpen: (id: string) => void
}) {
  const [typed, setTyped] = useState('')
  const [concern, setConcern] = useState(first)
  const [serviceType, setServiceType] = useState<ServiceType>()
  const [atHome, setAtHome] = useState(false)
  const search = useDeferredValue(typed.trim())
  /** Shows the partners for every animal, also to someone who has a pet. */
  const [isAll, setAll] = useState(false)
  const pet = isAll ? undefined : pets.find(({ id }) => id === petId)
  const species = pet?.species
  /** An animal that few partners work with, in words. */
  const rare = pet && !['dog', 'cat'].includes(pet.species) ? kindOf(pet.species) : ''
  // The server refuses the others for such a pet.
  const needsExperience = work === 'training' && pet?.temperament === 'aggressive'
  const query = queryOf({ atHome, concern, latitude: near?.latitude, longitude: near?.longitude, search, serviceType, species, work })
  const load = useCallback(() => api(`/pet-care/providers?${query}`, listSchema), [query])
  const { data: all, error, isLoading, reload } = useLoad(load, 0, `pet-care/${query}`)
  const data = needsExperience ? all?.filter(({ takesAggressive }) => takesAggressive) : all
  const isVet = work === 'veterinary'
  return (
    <>
      <Header onBack={onBack} title={titles[work].title} />
      <Body>
        {search === '' && <Cover {...covers[work]} />}
        <SearchBox editable label={titles[work].hint} onChange={setTyped} value={typed} />
        {pets.length > 0 && (
          <Pick
            label="For"
            onPick={(id) => {
              setAll(id === ALL)
              if (id !== ALL) onPetId(id)
            }}
            options={[...pets.map(({ id, name }) => [id, name] as const), [ALL, 'All animals'] as const]}
            value={pet?.id ?? ALL}
          />
        )}
        <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
          <Chip label="Comes to my home" on={atHome} onPress={() => setAtHome(!atHome)} />
          {isVet
            ? concerns.map((one) => <Chip key={one} label={concernNames[one]} on={one === concern} onPress={() => setConcern(one === concern ? undefined : one)} />)
            : work === 'grooming' && serviceTypes.filter((type) => workOf[type] === work).map((type) => <Chip key={type} label={serviceTypeNames[type]} on={type === serviceType} onPress={() => setServiceType(type === serviceType ? undefined : type)} />)}
        </ScrollView>
        {needsExperience && <Words style={text.strong}>{pet.name} is marked as aggressive, so you only see trainers with experience of such animals.</Words>}
        {concern && <Words style={text.small}>This finds a vet who helps with it. It does not say what your pet has.</Words>}
        {error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : isLoading ? <Loading /> : (
          <>
            {data?.length === 0 && (
              <Notice
                body={needsExperience ? 'No trainer near you has this experience yet. Please ask your vet for someone who can help.' : rare ? `Few partners work with a ${rare}. Look at all animals, or call a clinic from the emergency page.` : 'Try fewer filters. More partners join every week.'}
                icon={icons.search}
                title="Nobody found near you"
              />
            )}
            {data?.map((provider) => <ProviderCard key={provider.id} onPress={() => onOpen(provider.id)} provider={provider} />)}
          </>
        )}
      </Body>
    </>
  )
}

const placeOf = ({ distanceKm, area, city }: ProviderDto) => [distanceKm === null ? '' : showKm(distanceKm), area || city].filter(Boolean).join(' · ')

export function ProviderCard({ provider, onPress }: { provider: ProviderDto; onPress: () => void }) {
  return (
    <Press accessibilityLabel={provider.name} onPress={onPress} style={[box.card, styles.card]}>
      <Photo icon={icons.paw} style={styles.photo} uri={provider.image} />
      <View style={styles.words}>
        <Words style={styles.name}>{provider.name}</Words>
        {provider.registration && <Words>{provider.registration.vetName}</Words>}
        <Words>{placeOf(provider)}</Words>
        {provider.works.includes('training') && provider.takesAggressive && <Words>Experience with aggressive animals</Words>}
        <View style={box.row}>
          {provider.ratingCount > 0 ? <><Stars value={provider.rating} /><Words>{provider.rating} ({provider.ratingCount})</Words></> : <Words>New here</Words>}
        </View>
        <View style={box.between}>
          <Words style={text.strong}>{provider.fromPaise === null ? 'No prices yet' : `From ${rupees(provider.fromPaise)}`}</Words>
          <StatusPill label={provider.isOpenNow ? 'Open now' : 'Closed now'} tone={provider.isOpenNow ? 'done' : 'live'} />
        </View>
      </View>
    </Press>
  )
}

/** Phone numbers first: no form stands between a hurt animal and a vet. */
export function Emergency({ near, species: first, onBack }: { near: Point | undefined; species: Species; onBack: () => void }) {
  const [at, setAt] = useState(near)
  const [species, setSpecies] = useState(first)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const find = async () => {
    setBusy(true)
    setProblem('')
    try {
      setAt(await locate())
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy(false)
  }
  return (
    <>
      <Header onBack={onBack} title="Emergency" />
      <Body>
        <Words>Call before you leave, so they can get ready. Keep your pet warm and quiet, and give no medicine or food unless the vet says so.</Words>
        <Pick label="My pet is a" onPick={setSpecies} options={(['dog', 'cat', 'bird', 'rabbit', 'other'] as const).map((kind) => [kind, speciesNames[kind]] as const)} value={species} />
        <Btn busy={busy} icon={icons.locate} label={at ? 'Search from where I am now' : 'Use my location'} onPress={() => void find()} tone="plain" />
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {at && <OpenClinics at={at} species={species} />}
      </Body>
    </>
  )
}

function OpenClinics({ at: { latitude, longitude }, species }: { at: Point; species: Species }) {
  const load = useCallback(() => api(`/pet-care/providers/emergency?${queryOf({ latitude, longitude, species })}`, listSchema), [latitude, longitude, species])
  const { data, error, isLoading, reload } = useLoad(load)
  if (error && !isLoading) return <Failed error={error} onRetry={() => void reload()} />
  if (isLoading || !data) return <Loading />
  if (!data.length) return <Notice body="No partner within 100 km takes emergencies right now. Please search for a government veterinary hospital near you." icon={icons.phone} title="No open clinic found" />
  return data.map((clinic) => (
    <View key={clinic.id} style={box.card}>
      <Words style={styles.name}>{clinic.name}</Words>
      <Words>{placeOf(clinic)} · {clinic.addressLine}</Words>
      <Btn icon={icons.phone} label={`Call ${clinic.emergencyPhone}`} onPress={() => void Linking.openURL(`tel:+91${clinic.emergencyPhone}`).catch(() => undefined)} tone="danger" />
      <Btn icon={icons.pin} label="Show the way" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${clinic.location.latitude},${clinic.location.longitude}`).catch(() => undefined)} tone="plain" />
    </View>
  ))
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14 },
  photo: { borderRadius: 18, height: 96, width: 84 },
  words: { flex: 1, gap: 3 },
  name: { color: k.text, fontSize: 16, fontWeight: '700', lineHeight: 21 },
})
