import { useCallback, useDeferredValue, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { Species } from '@shared/contracts/pet-care'
import { ADOPTION_PAGE, adoptionListingSchema, adoptionPageSchema, adoptionSpecies, applicationSchema, openApplicationStates } from '@shared/contracts/pet-care/adoption'
import type { AdoptionAnimal, AdoptionListingDto, AgeGroup, ApplicationDto } from '@shared/contracts/pet-care/adoption'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import type { Point } from '../../places'
import { Application } from './AdoptionCase'
import { ApplyForm } from './AdoptionForm'
import { ReportSheet, animalLine, applicationWords, honestWords, temperNames } from './AdoptionParts'
import type { FeatureProps } from './features'
import { showDay, showKm } from './model'
import { Body, Btn, Chip, Failed, Footer, Header, Line, Loading, Notice, Photo, Photos, Pick, Press, SearchBox, SectionHead, StatusPill, TextLink, Words, box, icons, k, text } from './parts'

type Route = { name: 'animal' | 'apply' | 'application'; id: string }

const mineSchema = z.array(applicationSchema)
const fetchMine = () => api('/pet-care/adoption/applications', mineSchema)

/** Animals of checked shelters that look for a home (M08-F10), and the way to give them one. */
export function AdoptionPages(props: FeatureProps) {
  const { user, pets, address, near, startId, onAddress, onBack, onChanged, onPet, onPetsChanged } = props
  const { pages, open, back, reset } = usePages<Route>()
  const mine = useLoad(fetchMine, 20_000)
  const changed = () => Promise.all([mine.reload(), onChanged()])
  const application = (id: string, close: () => void) => (
    <Application
      id={id}
      onBack={close}
      onChanged={changed}
      onOpenPet={async (petId) => {
        await onPetsChanged()
        onPet(petId)
      }}
      onPetsChanged={onPetsChanged}
      user={user}
    />
  )
  const show = ({ name, id }: Route) => {
    if (name === 'animal') return <Animal id={id} onApplication={(at) => open({ id: at, name: 'application' })} onApply={() => open({ id, name: 'apply' })} onBack={back} />
    if (name === 'application') return application(id, back)
    return (
      <ApplyForm
        address={address} id={id} onAddress={onAddress} onBack={back} pets={pets} user={user}
        onDone={async (at) => {
          await changed()
          reset({ id: at, name: 'application' })
        }}
      />
    )
  }
  return (
    <Stack
      back={back}
      first={() =>
        startId ? application(startId, onBack) : (
          <Animals mine={mine.data ?? []} near={near} onApplication={(id) => open({ id, name: 'application' })} onBack={onBack} onOpen={(id) => open({ id, name: 'animal' })} />
        )
      }
      onClose={onBack}
      pages={pages}
      show={(page) => <View style={box.page}>{show(page)}</View>}
    />
  )
}

const speciesOptions = adoptionSpecies.map((id) => [id, speciesNames[id]] as const)
const ageOptions = [['baby', 'Under 1 year'], ['young', '1 to 3 years'], ['adult', '3 to 8 years'], ['senior', 'Over 8 years']] as const
const homeOptions = [['flat', 'I live in a flat'], ['house', 'I live in a house']] as const
const companies = [['children', 'Good with children'], ['dogs', 'Good with dogs'], ['cats', 'Good with cats']] as const
type Company = (typeof companies)[number][0]

function Animals({ near, mine, onBack, onOpen, onApplication }: { near: Point | undefined; mine: ApplicationDto[]; onBack: () => void; onOpen: (id: string) => void; onApplication: (id: string) => void }) {
  const [typed, setTyped] = useState('')
  const [species, setSpecies] = useState<Species>()
  const [age, setAge] = useState<AgeGroup>()
  const [home, setHome] = useState<'flat' | 'house'>()
  const [company, setCompany] = useState<Company[]>([])
  const [isNear, setNear] = useState(near !== undefined)
  const [count, setCount] = useState(1)
  const search = useDeferredValue(typed.trim())
  const place = isNear ? near : undefined
  const query = [
    species && `species=${species}`, age && `age=${age}`, home && `home=${home}`, ...company.map((one) => `${one}=true`), search && `search=${encodeURIComponent(search)}`,
    place && `latitude=${place.latitude}&longitude=${place.longitude}`,
  ].filter(Boolean).join('&')
  const load = useCallback(async () => {
    const pages = await Promise.all(Array.from({ length: count }, (_, i) => api(`/pet-care/adoption/animals?${query}&page=${i + 1}`, adoptionPageSchema)))
    // An animal can move to the next page between two answers.
    const found = new Map(pages.flatMap(({ listings }) => listings).map((one) => [one.id, one]))
    return { listings: [...found.values()], total: pages[0]!.total }
  }, [count, query])
  const { data, error, isLoading, reload } = useLoad(load, 0, `pet-care/adoption/${query}/${count}`)
  /** A new question starts at the first page again. */
  const first = <T,>(change: (value: T) => void) => (value: T) => {
    change(value)
    setCount(1)
  }
  const pick = <T extends string>(now: T | undefined, change: (value: T | undefined) => void) => first((value: T) => change(value === now ? undefined : value))
  const open = mine.filter(({ status }) => (openApplicationStates as readonly string[]).includes(status))
  return (
    <>
      <Header onBack={onBack} title="Adopt a pet" />
      <Body>
        {open.map((one) => {
          const { label, tone } = applicationWords[one.status]
          return (
            <Press accessibilityLabel={`Your application for ${one.animal.name}, ${label}`} key={one.id} onPress={() => onApplication(one.id)} style={box.card}>
              <View style={box.between}><Words style={[text.strong, box.fill]}>Your application for {one.animal.name}</Words><StatusPill label={label} tone={tone} /></View>
              <Words>{one.shelter.name}</Words>
            </Press>
          )
        })}
        <Words>These animals live in checked shelters. Nobody sells them: you apply, meet the animal, and the shelter chooses the right home.</Words>
        <SearchBox editable label="Name, breed or area" onChange={first(setTyped)} value={typed} />
        <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
          {near && <Chip icon={icons.pin} label="Near me" on={isNear} onPress={() => first(setNear)(!isNear)} />}
          {speciesOptions.map(([id, name]) => <Chip key={id} label={name} on={id === species} onPress={() => pick(species, setSpecies)(id)} />)}
        </ScrollView>
        <Pick label="Age" onPick={pick(age, setAge)} options={ageOptions} value={age} />
        <Pick label="Your home" onPick={pick(home, setHome)} options={homeOptions} value={home} />
        <View accessibilityLabel="Who lives with you" style={styles.chips}>
          {companies.map(([id, name]) => <Chip key={id} label={name} on={company.includes(id)} onPress={() => first(setCompany)(company.includes(id) ? company.filter((one) => one !== id) : [...company, id])} />)}
        </View>
        {error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : isLoading || !data ? <Loading /> : (
          <>
            {data.listings.length === 0 && <Notice body={place ? 'Try fewer filters, or look further than near you.' : 'Try fewer filters. New animals come every week.'} icon={icons.search} title="No animal found" />}
            {data.listings.map((one) => <AnimalCard key={one.id} listing={one} onPress={() => onOpen(one.id)} />)}
            {data.listings.length < data.total && count * ADOPTION_PAGE < data.total && <Btn label="Show more" onPress={() => setCount(count + 1)} tone="plain" />}
          </>
        )}
      </Body>
    </>
  )
}

const placeOf = ({ animal, shelter, distanceKm }: AdoptionListingDto) => [distanceKm === null ? '' : showKm(distanceKm), animal.area || shelter.area || shelter.city].filter(Boolean).join(' · ')
function AnimalCard({ listing, onPress }: { listing: AdoptionListingDto; onPress: () => void }) {
  const { animal, shelter } = listing
  return (
    <Press accessibilityLabel={`${animal.name}, ${animalLine(animal)}`} onPress={onPress} style={[box.card, styles.card]}>
      <Photo icon={icons.paw} style={styles.photo} uri={animal.photos[0]!} />
      <View style={styles.words}>
        <View style={box.between}>
          <Words style={[styles.name, box.fill]}>{animal.name}</Words>
          {listing.isReserved && <StatusPill label="Reserved" tone="off" />}
        </View>
        <Words>{animalLine(animal)}</Words>
        <Words>{temperNames[animal.temperament]}{animal.illnesses || animal.specialNeeds ? ', needs special care' : ''}</Words>
        <Words>{shelter.name}</Words>
        <Words>{placeOf(listing)}</Words>
      </View>
    </Press>
  )
}

const needsOf = (animal: AdoptionAnimal) => [
  animal.flatIsFine ? 'A flat is fine' : 'Not for a flat', animal.needsGarden && 'Needs a garden', animal.noSmallChildren && 'No small children', animal.needsExperience && 'Someone with experience',
].filter(Boolean).join('\n')

/** One animal: its health and temper first, and nothing left out. */
function Animal({ id, onBack, onApply, onApplication }: { id: string; onBack: () => void; onApply: () => void; onApplication: (id: string) => void }) {
  const load = useCallback(() => api(`/pet-care/adoption/animals/${id}`, adoptionListingSchema), [id])
  const { data, error, reload } = useLoad(load, 30_000)
  const [isReporting, setReporting] = useState(false)
  if (!data) return <><Header onBack={onBack} title="Adopt a pet" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { animal, shelter, myApplicationId } = data
  return (
    <>
      <Header onBack={onBack} title={animal.name} />
      <Body hasFooter>
        <Photo icon={icons.paw} style={styles.cover} uri={animal.photos[0]!} />
        <Photos photos={animal.photos.slice(1)} />
        <Words style={text.strong}>{animalLine(animal)}</Words>
        <View style={box.card}>
          <Words style={text.strong}>Health</Words>
          <Line name="Vaccinated" value={honestWords[animal.vaccinated]} />
          {animal.vaccinations.map((one) => <Line key={`${one.title}${one.happenedOn}`} name={one.title} value={`until ${showDay(one.validUntil)}`} />)}
          <Line name="Neutered" value={honestWords[animal.neutered]} />
          <Words>{animal.illnesses ? `Illnesses: ${animal.illnesses}` : 'The shelter knows of no illness.'}</Words>
          {animal.specialNeeds !== '' && <Words>Special needs: {animal.specialNeeds}</Words>}
        </View>
        <View style={box.card}>
          <Words style={text.strong}>Behaviour</Words>
          <Line name="Temper" value={temperNames[animal.temperament]} />
          <Line name="Good with children" value={honestWords[animal.goodWithChildren]} />
          <Line name="Good with dogs" value={honestWords[animal.goodWithDogs]} />
          <Line name="Good with cats" value={honestWords[animal.goodWithCats]} />
          {animal.behaviourNote !== '' && <Words>{animal.behaviourNote}</Words>}
        </View>
        <View style={box.card}>
          <Words style={text.strong}>The home it needs</Words>
          <Words>{needsOf(animal)}</Words>
          {animal.homeNote !== '' && <Words>{animal.homeNote}</Words>}
        </View>
        <View>
          <SectionHead title={`The story of ${animal.name}`} />
          <Words>{animal.story}</Words>
        </View>
        <View style={box.card}>
          <Words style={text.strong}>{shelter.name}</Words>
          <Words>{placeOf(data)}</Words>
          <Words>{animal.process}</Words>
          <Words style={text.small}>Our team has checked this shelter and this page.</Words>
        </View>
        {animal.feePaise > 0 && (
          <View style={box.card}>
            <Line name="Fee of the shelter" strong value={rupees(animal.feePaise)} />
            <Words>{animal.feeWhy}</Words>
            <Words style={text.small}>Our team has approved this fee. You pay it to the shelter, not in this app. Nobody may ask for more.</Words>
          </View>
        )}
        <View style={styles.center}><TextLink label="Report this page" onPress={() => setReporting(true)} tint={k.danger} /></View>
      </Body>
      <Footer problem="">
        {myApplicationId ? <Btn label="See your application" onPress={() => onApplication(myApplicationId)} /> : data.canApply ? <Btn label={`Apply for ${animal.name}`} onPress={onApply} /> : (
          <Words>{data.isReserved ? `The shelter has someone in mind for ${animal.name}. If it does not work out, you can apply again.` : 'This shelter takes no applications right now.'}</Words>
        )}
      </Footer>
      {isReporting && <ReportSheet id={id} onClose={() => setReporting(false)} />}
    </>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14 },
  center: { alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cover: { borderRadius: 22, height: 240, width: '100%' },
  name: { color: k.text, fontSize: 16, fontWeight: '700', lineHeight: 21 },
  photo: { borderRadius: 18, height: 116, width: 96 },
  words: { flex: 1, gap: 3 },
})
