import { useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { coatNames, coats, isHairless, sizeNames, sizes, speciesNames, temperaments, vaccineNames, vaccines } from '@shared/contracts/pet-care'
import type { Vaccine } from '@shared/contracts/pet-care'
import { adoptionAnimalInputSchema, adoptionSpecies, adoptionVaccinationSchema, ownedListingSchema, yesNo } from '@shared/contracts/pet-care/adoption'
import type { AdoptionAnimal, AdoptionVaccination, OwnedListingDto } from '@shared/contracts/pet-care/adoption'
import { Plus } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Fill, Heading, Input, Link, Page, Row, Sheet, Strong, Text } from '../../ui'
import { useBusy } from '../../useLoad'
import { honestWords, wrongIn } from './AdoptionParts'
import { inForm, maskDate, showDay, temperWords, toDay, toPaise } from './model'
import { Check, PhotoField } from './parts'
import { whyOf } from './why'

const speciesOptions = adoptionSpecies.map((one) => [one, speciesNames[one]] as const)
const sizeOptions = sizes.map((one) => [one, sizeNames[one]] as const)
const coatOptions = coats.map((one) => [one, coatNames[one]] as const)
const sexOptions = [['male', 'Male'], ['female', 'Female'], ['unknown', 'Not known']] as const
const honestOptions = yesNo.map((one) => [one, honestWords[one]] as const)
const temperOptions = temperaments.map((one) => [one, temperWords[one]] as const)

/** "032024" → "03/2024" */
const maskMonth = (text: string) => {
  const digits = text.replace(/\D/g, '').slice(0, 6)
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits
}
const texts = ['name', 'breed', 'illnesses', 'specialNeeds', 'behaviourNote', 'homeNote', 'story', 'process', 'area', 'feeWhy'] as const
type Words = Record<(typeof texts)[number] | 'birthMonth' | 'fee', string>
type Picked = Partial<Pick<AdoptionAnimal, 'species' | 'sex' | 'size' | 'coat' | 'vaccinated' | 'neutered' | 'temperament' | 'goodWithChildren' | 'goodWithDogs' | 'goodWithCats'>> &
  Pick<AdoptionAnimal, 'photos' | 'vaccinations' | 'flatIsFine' | 'needsGarden' | 'noSmallChildren' | 'needsExperience'>

const wordsOf = (animal: AdoptionAnimal | undefined): Words => ({
  ...(Object.fromEntries(texts.map((name) => [name, animal?.[name] ?? ''])) as Record<(typeof texts)[number], string>),
  birthMonth: animal ? animal.birthMonth.split('-').reverse().join('/') : '', fee: animal?.feePaise ? inForm(animal.feePaise) : '',
})
const empty: Picked = { flatIsFine: true, needsExperience: false, needsGarden: false, noSmallChildren: false, photos: [], vaccinations: [] }

/** One animal. Everything goes to our team first, and customers see it after that. */
export function ListingForm({ path, listing, onBack, onDone }: { path: string; listing: OwnedListingDto | undefined; onBack: () => void; onDone: () => void }) {
  const [before] = useState(() => listing?.next?.animal ?? listing?.live ?? undefined)
  const [words, setWords] = useState(() => wordsOf(before))
  const [picked, setPicked] = useState<Picked>(before ?? empty)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isAdding, setAdding] = useState(false)
  const [busy, run] = useBusy()
  const corrected = (name: string) => setErrors((now) => ({ ...now, [name]: '', all: '' }))
  const set = <K extends keyof Picked>(name: K) => (value: Picked[K]) => {
    setPicked((now) => ({ ...now, [name]: value }))
    corrected(name)
  }
  const problem = (name: string) => (errors[name] ? <Text size="caption" tone="danger">{errors[name]}</Text> : null)
  const field = (name: keyof Words, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input {...more} error={errors[name === 'fee' ? 'feePaise' : name] || undefined} label={label} onChangeText={(next) => {
      setWords((now) => ({ ...now, [name]: name === 'birthMonth' ? maskMonth(next) : next }))
      corrected(name === 'fee' ? 'feePaise' : name)
    }} value={words[name]} />
  )
  const honest = (name: 'vaccinated' | 'neutered' | 'goodWithChildren' | 'goodWithDogs' | 'goodWithCats', label: string) => (
    <><Choices label={label} onPress={set(name)} options={honestOptions} value={picked[name]} />{problem(name)}</>
  )
  const save = () =>
    void run(async () => {
      const { birthMonth, fee, ...rest } = words
      const feePaise = fee.trim() ? toPaise(fee) : 0
      const hasCoat = picked.species !== undefined && !isHairless(picked.species)
      // `picked` starts as the whole animal from before, so the words go over it.
      const body = { ...picked, ...rest, coat: hasCoat ? picked.coat : undefined, birthMonth: birthMonth.split('/').reverse().join('-'), feePaise }
      const wrong = { ...wrongIn(adoptionAnimalInputSchema, body), ...(feePaise === undefined ? { feePaise: 'Enter an amount in rupees, such as 500.' } : {}), ...(hasCoat && !picked.coat ? { coat: 'Choose the coat.' } : {}) }
      if (Object.keys(wrong).length) return setErrors({ ...wrong, all: 'Please correct the fields above.' })
      setErrors({})
      try {
        await api(`${path}/adoption/listings${listing ? `/${listing.id}` : ''}`, ownedListingSchema, { body, method: listing ? 'PUT' : 'POST' })
        onDone()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })
  return (
    <Page
      onBack={onBack}
      overlay={isAdding ? <VaccinationSheet onAdd={(one) => {
        setPicked((now) => ({ ...now, vaccinated: 'yes', vaccinations: [...now.vaccinations, one] }))
        corrected('vaccinations')
        setAdding(false)
      }} onClose={() => setAdding(false)} /> : undefined}
      title={before ? `Change ${before.name}` : 'Add an animal'}
    >
      <Text tone="muted">Our team looks at everything you write before customers see it. Animals are not sold here, so do not write a price. Protected wild animals, such as parrots, tortoises and owls, cannot be listed.</Text>
      <Box>
        <PhotoField label="Photos, 1 to 8. The first one is the big one." max={8} onChange={set('photos')} photos={picked.photos} />
        {problem('photos')}
        {field('name', 'Name', { maxLength: 60 })}
        <Choices label="Animal" onPress={set('species')} options={speciesOptions} value={picked.species} />
        {problem('species')}
        {field('breed', picked.species === 'bird' || picked.species === 'other' ? 'Which animal it is' : 'Breed (optional)', { maxLength: 60 })}
        <Choices label="Sex" onPress={set('sex')} options={sexOptions} value={picked.sex} />
        {field('birthMonth', 'Born about (month and year)', { keyboardType: 'number-pad', maxLength: 7, placeholder: 'MM/YYYY' })}
        <Choices label="Size" onPress={set('size')} options={sizeOptions} value={picked.size} />
        {problem('size')}
        {picked.species !== undefined && !isHairless(picked.species) && <Choices label="Coat" onPress={set('coat')} options={coatOptions} value={picked.coat} />}
        {problem('coat')}
      </Box>
      <Heading>Health</Heading>
      <Box>
        <Text size="caption" tone="muted">Be honest. A family that knows everything keeps the animal.</Text>
        {honest('vaccinated', 'Vaccinated')}
        {picked.vaccinations.map((one, i) => (
          <Row key={`${one.title}${one.happenedOn}`}>
            <Fill><Text>{one.title}</Text><Text size="caption" tone="muted">Until {showDay(one.validUntil)}</Text></Fill>
            <Link danger label="Remove" onPress={() => set('vaccinations')(picked.vaccinations.filter((_, at) => at !== i))} />
          </Row>
        ))}
        {problem('vaccinations')}
        {picked.vaccinations.length < 10 && <Button icon={Plus} label="Add a vaccination" onPress={() => setAdding(true)} tone="soft" />}
        {honest('neutered', 'Neutered')}
        {field('illnesses', 'Known illnesses (empty: none)', { maxLength: 500, multiline: true })}
        {field('specialNeeds', 'Special needs, such as medicine or food (optional)', { maxLength: 500, multiline: true })}
      </Box>
      <Heading>Behaviour</Heading>
      <Box>
        <Choices label="Temper" onPress={set('temperament')} options={temperOptions} value={picked.temperament} />
        {problem('temperament')}
        {honest('goodWithChildren', 'Good with children')}
        {honest('goodWithDogs', 'Good with dogs')}
        {honest('goodWithCats', 'Good with cats')}
        {field('behaviourNote', 'What a new family should know (optional)', { maxLength: 500, multiline: true })}
      </Box>
      <Heading>The new home</Heading>
      <Box>
        <Check label="A flat is fine" onChange={set('flatIsFine')} value={picked.flatIsFine} />
        {problem('flatIsFine')}
        <Check label="Needs a garden" onChange={set('needsGarden')} value={picked.needsGarden} />
        <Check label="No small children" onChange={set('noSmallChildren')} value={picked.noSmallChildren} />
        <Check label="Needs someone with experience" onChange={set('needsExperience')} value={picked.needsExperience} />
        {field('homeNote', 'More about the home (optional)', { maxLength: 500, multiline: true })}
      </Box>
      <Heading>Story and adoption</Heading>
      <Box>
        {field('story', 'The story of the animal', { maxLength: 2000, multiline: true })}
        {field('process', 'How an adoption goes at your shelter', { maxLength: 1000, multiline: true })}
        {field('area', 'Area, when it is not at your shelter (optional)', { maxLength: 100 })}
      </Box>
      <Heading>Fee</Heading>
      <Box>
        <Text size="caption" tone="muted">Only when you must ask for costs, such as a vaccination. Customers see it after our team has approved it.</Text>
        {field('fee', 'Fee in ₹ (empty: none)', { keyboardType: 'decimal-pad', maxLength: 8 })}
        {field('feeWhy', 'What the fee is for', { maxLength: 300, multiline: true })}
      </Box>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Send to our team" onPress={save} />
    </Page>
  )
}

const OTHER = 'other'
const vaccineOptions = [...vaccines.map((one) => [one, vaccineNames[one]] as const), [OTHER, 'Another one'] as const]
function VaccinationSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (one: AdoptionVaccination) => void }) {
  const [vaccine, setVaccine] = useState<Vaccine | typeof OTHER>()
  const [title, setTitle] = useState('')
  const [given, setGiven] = useState('')
  const [until, setUntil] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = () => {
    const body = { happenedOn: toDay(given), title: vaccine && vaccine !== OTHER ? vaccineNames[vaccine] : title, validUntil: toDay(until), vaccine: vaccine === OTHER ? '' : vaccine }
    const wrong = {
      ...wrongIn(adoptionVaccinationSchema, body), ...(vaccine ? {} : { vaccine: 'Choose the vaccine.' }), ...(body.happenedOn ? {} : { happenedOn: 'Write the date as day/month/year.' }), ...(body.validUntil ? {} : { validUntil: 'Write the date as day/month/year.' }),
    }
    if (Object.keys(wrong).length) return setErrors(wrong)
    onAdd(adoptionVaccinationSchema.parse(body))
  }
  return (
    <Sheet onClose={onClose} title="Add a vaccination">
      <Choices label="Vaccine" onPress={setVaccine} options={vaccineOptions} value={vaccine} />
      {errors.vaccine ? <Text size="caption" tone="danger">{errors.vaccine}</Text> : null}
      {vaccine === OTHER && <Input error={errors.title} label="Name of the vaccine" maxLength={120} onChangeText={setTitle} value={title} />}
      <Input error={errors.happenedOn} keyboardType="number-pad" label="Given on" maxLength={10} onChangeText={(next) => setGiven(maskDate(next))} placeholder="DD/MM/YYYY" value={given} />
      <Input error={errors.validUntil} keyboardType="number-pad" label="Valid until" maxLength={10} onChangeText={(next) => setUntil(maskDate(next))} placeholder="DD/MM/YYYY" value={until} />
      <Button label="Add it" onPress={add} />
      <Strong>Keep the paper</Strong>
      <Text size="caption" tone="muted">The new family gets these dates in the profile of their pet.</Text>
    </Sheet>
  )
}
