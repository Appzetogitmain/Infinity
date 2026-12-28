import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Address } from '@shared/contracts/addresses'
import { ApiRequestError } from '@shared/contracts/http'
import { speciesNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { adoptionListingSchema, applicationSchema, applyToAdoptSchema } from '@shared/contracts/pet-care/adoption'
import type { AdoptionHome } from '@shared/contracts/pet-care/adoption'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { AddPhotos } from './AdoptionParts'
import { inForm, maskDate, toDay } from './model'
import { Body, Btn, Check, Failed, Field, Footer, Header, Loading, Notice, Pick, SectionHead, TextLink, Words, box, text } from './parts'
import { whyOf } from './why'

const yesNo = [['yes', 'Yes'], ['no', 'No']] as const
type Answer = 'yes' | 'no'
/** "" stays wrong, so an empty box is never read as 0. */
const toNumber = (words: string) => (/^\d{1,2}$/.test(words.trim()) ? Number(words) : undefined)

/** What the shelter has to know about the new home. */
export function ApplyForm({ id, user, pets, address, onAddress, onBack, onDone }: {
  id: string; user: User; pets: PetDto[]; address: Address | undefined; onAddress: () => void; onBack: () => void; onDone: (id: string) => Promise<void>
}) {
  const load = useCallback(() => api(`/pet-care/adoption/animals/${id}`, adoptionListingSchema), [id])
  const { data: listing, error, reload } = useLoad(load)
  const [words, setWords] = useState({
    birthDate: inForm(user.born ?? null), childrenAges: '', experience: '', fullName: user.name, hoursAlone: '', people: '', why: '',
    otherPets: pets.map((pet) => `${pet.name}, ${speciesNames[pet.species].toLowerCase()}`).join('; ').slice(0, 300),
  })
  const [type, setType] = useState<AdoptionHome['type']>()
  const [owned, setOwned] = useState<AdoptionHome['owned']>()
  const [landlord, setLandlord] = useState<Answer>()
  const [garden, setGarden] = useState<Answer>()
  const [photos, setPhotos] = useState<string[]>([])
  const [isAdult, setAdult] = useState(false)
  const [maySend, setMaySend] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'send' | 'photo'>()
  const [key, setKey] = useState(newId)
  const corrected = (name: string) => setErrors((now) => ({ ...now, [name]: '', all: '' }))
  const picking = <T,>(name: string, pick: (value: T) => void) => (value: T) => {
    pick(value)
    corrected(name)
  }
  const field = (name: keyof typeof words, label: string, more: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field label={label} value={words[name]} {...more} onChangeText={(next) => {
      setWords((now) => ({ ...now, [name]: name === 'birthDate' ? maskDate(next) : next }))
      corrected(name)
    }} {...(errors[name] ? { error: errors[name] } : {})} />
  )
  if (!listing) return <><Header onBack={onBack} title="Your application" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { animal, minAge, answerDays, shelter } = listing
  if (!listing.canApply && busy !== 'send') {
    return <><Header onBack={onBack} title="Your application" /><Notice action={{ label: 'Back', onPress: onBack }} body={listing.myApplicationId ? 'You find it on the page before.' : 'The shelter takes no more applications for this animal right now.'} title={listing.myApplicationId ? 'You have applied already' : 'Not possible now'} /></>
  }

  const send = async () => {
    const birthDate = toDay(words.birthDate)
    const ages = words.childrenAges.split(/[\s,]+/).filter(Boolean).map(toNumber)
    const checked = applyToAdoptSchema.safeParse({
      address, birthDate, fullName: words.fullName, isAdult, maySend, photos, why: words.why,
      home: {
        childrenAges: ages, experience: words.experience, hasGarden: garden && garden === 'yes', hoursAlone: toNumber(words.hoursAlone), landlordAllows: owned === 'rented' && landlord ? landlord === 'yes' : null,
        otherPets: words.otherPets, owned, people: toNumber(words.people), type,
      },
    })
    // The names of the fields inside "home" are the second part of the path.
    const issues = checked.success ? [] : checked.error.issues.map(({ path, message }) => [String((path[0] === 'home' ? path[1] : path[0]) ?? 'all'), message] as const)
    const wrong: Record<string, string> = {
      ...Object.fromEntries([...issues].reverse()),
      ...(birthDate ? {} : { birthDate: 'Write the date as day/month/year, such as 24/12/1990.' }),
      ...(ages.some((age) => age === undefined || age > 17) ? { childrenAges: 'Write the ages like this: 4, 9' } : {}),
      ...(garden ? {} : { hasGarden: 'Choose yes or no.' }),
      ...(owned === 'rented' && !landlord ? { landlordAllows: 'Tell if your landlord allows an animal.' } : {}),
      ...(address ? {} : { address: 'Choose where the animal would live.' }),
    }
    if (!checked.success || Object.keys(wrong).length) return setErrors({ ...wrong, all: 'Please correct the fields above.' })
    setBusy('send')
    setErrors({})
    try {
      const application = await api(`/pet-care/adoption/animals/${id}/applications`, applicationSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(application.id)
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      if (e instanceof ApiRequestError) setKey(newId())
      setBusy(undefined)
    }
  }
  const needs = [animal.needsGarden && 'a garden', animal.noSmallChildren && 'a home without small children', animal.needsExperience && 'someone with experience', !animal.flatIsFine && !animal.needsGarden && 'a house, not a flat'].filter(Boolean)
  return (
    <>
      <Header onBack={onBack} title={`Apply for ${animal.name}`} />
      <Body hasFooter>
        <Words>{shelter.name} reads this and answers within {answerDays === 1 ? '1 day' : `${answerDays} days`}. Please be honest: a good match lasts a lifetime.</Words>
        {needs.length > 0 && <View style={box.card}><Words style={text.strong}>{animal.name} needs</Words><Words>{needs.join(', ')}. You can still apply and tell the shelter how it would work.</Words></View>}
        <View style={styles.group}>
          <SectionHead title="About you" />
          {field('fullName', 'Your full name', { autoCapitalize: 'words', maxLength: 80 })}
          {field('birthDate', 'Date of birth', { keyboardType: 'number-pad', maxLength: 10, placeholder: 'DD/MM/YYYY' })}
          <Words style={text.small}>You have to be at least {minAge} years old. The shelter calls you on {user.phone}, the number of your login.</Words>
        </View>
        <View style={styles.group}>
          <SectionHead title="Your home" />
          {address ? <View style={box.between}><Words style={box.fill}>{address.line}, {address.city} {address.pincode}</Words><TextLink label="Change" onPress={onAddress} /></View> : <Btn label="Choose your address" onPress={onAddress} tone="plain" />}
          {errors.address ? <Words style={text.error}>{errors.address}</Words> : null}
          <Words style={text.small}>The shelter sees only the city now, and the address when a meeting is planned.</Words>
          <Pick error={errors.type} label="You live in a" onPick={picking('type', setType)} options={[['flat', 'Flat'], ['house', 'House']] as const} value={type} />
          <Pick error={errors.owned} label="The home is" onPick={picking('owned', setOwned)} options={[['own', 'Our own'], ['rented', 'Rented']] as const} value={owned} />
          {owned === 'rented' && <Pick error={errors.landlordAllows} label="Does your landlord allow an animal?" onPick={picking('landlordAllows', setLandlord)} options={yesNo} value={landlord} />}
          <Pick error={errors.hasGarden} label="Is there a garden?" onPick={picking('hasGarden', setGarden)} options={yesNo} value={garden} />
          {field('people', 'How many people live there?', { keyboardType: 'number-pad', maxLength: 2 })}
          {field('childrenAges', 'Ages of the children (empty: none)', { maxLength: 40, placeholder: '4, 9' })}
          {field('otherPets', 'Other pets (optional)', { maxLength: 300, multiline: true })}
          {field('hoursAlone', 'Hours a day the animal would be alone', { keyboardType: 'number-pad', maxLength: 2 })}
          <AddPhotos label="Photos of your home (optional)" max={6} onBusy={(on) => setBusy(on ? 'photo' : undefined)} onChange={setPhotos} photos={photos} user={user} />
        </View>
        <View style={styles.group}>
          <SectionHead title="You and animals" />
          {field('why', `Why would you like to adopt ${animal.name}?`, { maxLength: 1000, multiline: true })}
          {field('experience', 'Your experience with animals (optional)', { maxLength: 1000, multiline: true })}
        </View>
        <View>
          <Check label="I am an adult" on={isAdult} onChange={picking('isAdult', setAdult)} />
          {errors.isAdult ? <Words style={text.error}>{errors.isAdult}</Words> : null}
          <Check about="Only this shelter reads them, and nobody else." label="The shelter may read my answers" on={maySend} onChange={picking('maySend', setMaySend)} />
          {errors.maySend ? <Words style={text.error}>{errors.maySend}</Words> : null}
        </View>
      </Body>
      <Footer problem={errors.all ?? ''}>
        <Btn busy={busy === 'send'} disabled={busy === 'photo'} label="Send application" onPress={() => void send()} />
      </Footer>
    </>
  )
}

const styles = StyleSheet.create({ group: { gap: 12 } })
