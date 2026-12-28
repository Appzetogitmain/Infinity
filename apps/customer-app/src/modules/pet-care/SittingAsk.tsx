import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Address } from '@shared/contracts/addresses'
import { ApiRequestError } from '@shared/contracts/http'
import type { PetDto } from '@shared/contracts/pet-care'
import { NO_VISITORS, requestSittingSchema, sitterOfferSchema, sittingKinds, sittingSchema } from '@shared/contracts/pet-care/sitting'
import type { AccessMethod, SitterOffer, SittingKind } from '@shared/contracts/pet-care/sitting'
import { z } from 'zod'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { AccessFields, countWords, kindWords, oneOf } from './SittingParts'
import { addDays, dayName, inForm, maskDate, problemsOf, showClock, showKm, toDay, toPaise, today } from './model'
import { Body, Btn, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Photo, Pick, Press, SectionHead, Stars, TextLink, Words, box, icons, k, text } from './parts'
import { explained, whyOf } from './why'

const offersSchema = z.array(sitterOfferSchema)
const kinds = sittingKinds.map((one) => [one, kindWords[one]] as const)
const MAX_DAYS = 60
const MAX_TIMES = 4
const hours = Array.from({ length: 17 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`)
/** "09:00" → "9:00 am" */
const clockWords = (time: string) => showClock(`2026-01-01T${time}:00+05:30`)

/** What the owner needs. The sitter is chosen on the next page. */
export type Wish = { kind: SittingKind; days: string[]; times: string[]; petIds: string[]; address: Address }

/** The pets, the days, the times and the place. It stays open below the sitters, so that nothing has to be typed again. */
export function WishForm({ pets, petId, address, onAddress, onAddPet, onNext }: { pets: PetDto[]; petId: string | undefined; address: Address | undefined; onAddress: () => void; onAddPet: () => void; onNext: (wish: Wish) => void }) {
  const [kind, setKind] = useState<SittingKind>('visit')
  const [picked, setPicked] = useState<string[]>()
  // A pet that was added from here is taken at once.
  const petIds = picked ?? (petId ? [petId] : [])
  const [typed, setTyped] = useState({ first: inForm(addDays(today(), 1)), last: inForm(addDays(today(), 3)) })
  /** Days in between on which nobody has to come. */
  const [skipped, setSkipped] = useState<string[]>([])
  const [times, setTimes] = useState<string[]>(['09:00'])
  const [problem, setProblem] = useState('')
  const first = toDay(typed.first)
  const last = toDay(typed.last)
  const wrong = {
    first: !first ? 'Write the day as day/month/year.' : first < today() ? 'This day is over.' : '',
    last: !last ? 'Write the day as day/month/year.' : first && last < first ? 'This is before the first day.' : first && last > addDays(first, MAX_DAYS - 1) ? `At most ${MAX_DAYS} days.` : '',
  }
  const range = first && last && !wrong.first && !wrong.last ? Array.from({ length: (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1 }, (_, i) => addDays(first, i)) : []
  const days = range.filter((day) => !skipped.includes(day))
  const toggle = (list: string[], one: string) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one])
  const next = () => {
    if (!pets.length) return onAddPet()
    const missing = !petIds.length ? 'Choose a pet.' : !days.length ? 'Choose the days.' : kind === 'visit' && !times.length ? 'Choose when the sitter should come.' : !address ? 'Choose your address.' : ''
    setProblem(missing)
    if (!missing && address) onNext({ address, days, kind, petIds, times: kind === 'visit' ? [...times].sort() : [] })
  }
  return (
    <>
      <Pick label="What do you need?" onPick={setKind} options={kinds} value={kind} />
      <Words>{kind === 'visit' ? 'The sitter comes one or more times a day, feeds and walks your pet, and leaves again.' : kind === 'day' ? 'The sitter stays with your pet for the whole day.' : 'The sitter sleeps at your home, so your pet is never alone at night.'}</Words>
      {pets.length > 0 && (
        <View>
          <Words style={styles.label}>For</Words>
          <View style={styles.chips}>{pets.map(({ id, name }) => <Chip key={id} label={name} on={petIds.includes(id)} onPress={() => setPicked(toggle(petIds, id))} />)}</View>
        </View>
      )}
      <View style={box.row}>
        <View style={box.fill}><Field error={typed.first.length === 10 ? wrong.first : ''} keyboardType="number-pad" label={kind === 'overnight' ? 'First night' : 'First day'} maxLength={10} onChangeText={(value) => setTyped((now) => ({ ...now, first: maskDate(value) }))} placeholder="DD/MM/YYYY" value={typed.first} /></View>
        <View style={box.fill}><Field error={typed.last.length === 10 ? wrong.last : ''} keyboardType="number-pad" label={kind === 'overnight' ? 'Last night' : 'Last day'} maxLength={10} onChangeText={(value) => setTyped((now) => ({ ...now, last: maskDate(value) }))} placeholder="DD/MM/YYYY" value={typed.last} /></View>
      </View>
      {range.length > 2 && (
        <View>
          <Words style={styles.label}>Tap a day on which nobody has to come</Words>
          <View style={styles.chips}>{range.map((day) => <Chip key={day} label={dayName(day)} on={!skipped.includes(day)} onPress={() => setSkipped((now) => toggle(now, day))} />)}</View>
        </View>
      )}
      {kind === 'visit' && (
        <View>
          <Words style={styles.label}>When should the sitter come each day? Up to {MAX_TIMES} times</Words>
          <View style={styles.chips}>{hours.map((time) => <Chip key={time} label={clockWords(time)} on={times.includes(time)} onPress={() => setTimes((now) => (now.includes(time) || now.length < MAX_TIMES ? toggle(now, time) : now))} />)}</View>
        </View>
      )}
      <View style={box.card}>
        <Words style={text.strong}>Your home</Words>
        {address && <Words>{[address.line, address.landmark, address.city].filter(Boolean).join(', ')}</Words>}
        <TextLink label={address ? 'Choose another address' : 'Choose the address'} onPress={onAddress} />
        <Words style={text.small}>Until you have paid, a sitter sees only the area and how far it is.</Words>
      </View>
      {problem !== '' && <Words style={text.error}>{problem}</Words>}
      <Btn icon={icons.search} label={pets.length ? 'See sitters and prices' : 'Add your pet and see sitters'} onPress={next} />
    </>
  )
}

function useSitters({ kind, days, times, petIds, address }: Wish) {
  const body = JSON.stringify({ days, kind, location: address.location, petIds, times })
  const load = useCallback(() => explained(api('/pet-care/sittings/search', offersSchema, { body: JSON.parse(body) as object, method: 'POST' })), [body])
  return useLoad(load, 0, `pet-care/sitters/${body}`)
}

export function Sitters({ wish, onBack, onOpen }: { wish: Wish; onBack: () => void; onOpen: (offer: SitterOffer) => void }) {
  const { data, error, isLoading, reload } = useSitters(wish)
  return (
    <>
      <Header onBack={onBack} title="Who can come" />
      <Body>
        <Words>Every sitter here has shown our team a police check. You can call or meet them before you pay.</Words>
        {error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : isLoading || !data ? <Loading /> : !data.length ? (
          <Notice body="No sitter near you is free at all of these times. Try other times or days, or look for boarding, where your pet stays at a checked place." icon={icons.search} title="Nobody is free" />
        ) : data.map((offer) => (
          <Press accessibilityLabel={`${offer.sitter.name}, ${offer.service.name}`} key={offer.service.id} onPress={() => onOpen(offer)} style={[box.card, styles.card]}>
            <Photo icon={icons.paw} style={styles.photo} uri={offer.sitter.image} />
            <View style={styles.words}>
              <Words style={text.strong}>{offer.sitter.name}</Words>
              <Words>{offer.service.name}{offer.service.minutes ? ` · ${offer.service.minutes} minutes` : ` · ${clockWords(offer.service.from)} to ${clockWords(offer.service.to)}`}</Words>
              <Words>{[showKm(offer.sitter.distanceKm), offer.sitter.area || offer.sitter.city].filter(Boolean).join(' · ')}</Words>
              <Rating {...offer.sitter} />
              <Words style={text.strong}>{rupees(offer.quote.totalPaise)} for {countWords(offer.quote.visits, wish.kind)}</Words>
            </View>
          </Press>
        ))}
      </Body>
    </>
  )
}
export const Rating = ({ rating, ratingCount }: { rating: number; ratingCount: number }) =>
  ratingCount > 0 ? <View style={box.row}><Stars value={rating} /><Words>{rating} ({ratingCount})</Words></View> : <Words>New here</Words>

const ideas = ['Feed', 'Fresh water', 'Walk', 'Clean the litter box', 'Give the medicine', 'Water the plants']

/** All that the sitter has to know, what may happen in an emergency, and the way in. */
export function AskSitting({ wish, offer, pets, onBack, onDone }: { wish: Wish; offer: SitterOffer; pets: PetDto[]; onBack: () => void; onDone: (id: string) => Promise<void> }) {
  // The price may have changed since the list was read.
  const { data: offers, reload } = useSitters(wish)
  const { sitter, service, quote } = offers?.find((one) => one.service.id === offer.service.id) ?? offer
  const [words, setWords] = useState({ backupName: '', backupPhone: '', food: '', houseRules: '', limit: '5000', medicine: '', rooms: '', routine: '', secret: '', vetName: '', vetPhone: '' })
  const [tasks, setTasks] = useState(['Feed', 'Fresh water'])
  const [task, setTask] = useState('')
  const [method, setMethod] = useState<AccessMethod>('door_code')
  const [isAgreed, setAgreed] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(newId)
  const set = (name: keyof typeof words, value: string) => {
    setWords((now) => ({ ...now, [name]: value }))
    setErrors((now) => ({ ...now, [name]: '', all: '' }))
  }
  const field = (name: keyof typeof words, label: string, more: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field label={label} value={words[name]} {...more} error={errors[name] ?? ''} onChangeText={(next) => set(name, next)} />
  )
  const addTask = () => {
    const name = task.trim()
    if (name.length >= 2 && !tasks.includes(name)) setTasks((now) => [...now, name])
    setTask('')
  }
  const names = pets.filter(({ id }) => wish.petIds.includes(id)).map(({ name }) => name).join(' and ')
  const ask = async () => {
    const limitPaise = toPaise(words.limit)
    const { address, days, times, petIds } = wish
    const checked = requestSittingSchema.safeParse({
      access: { method, secret: words.secret }, address, backup: { name: words.backupName, phone: words.backupPhone }, days, times, petIds, serviceId: service.id, tasks,
      emergency: { isAgreed, limitPaise, vetName: words.vetName, vetPhone: words.vetPhone }, expectedTotalPaise: quote.totalPaise,
      food: words.food, houseRules: words.houseRules, medicine: words.medicine, rooms: words.rooms, routine: words.routine,
    })
    if (!checked.success) {
      const inside: Record<string, string> = { name: 'backupName', phone: 'backupPhone' }
      const wrong = problemsOf(checked.error.issues.map(({ path, message }) => ({ message, path: [path[0] === 'backup' ? (inside[String(path[1])] ?? 'backupName') : path[0] === 'tasks' ? 'tasks' : (path.at(-1) ?? 'all')] })))
      return setErrors({ ...wrong, ...(limitPaise === undefined ? { limit: 'Enter an amount in rupees. 0 if they must always ask.' } : {}), all: 'Please correct the fields above.' })
    }
    setBusy(true)
    setErrors({})
    try {
      const sitting = await api('/pet-care/sittings', sittingSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(sitting.id)
    } catch (e) {
      setErrors({ all: whyOf(e) })
      if (e instanceof ApiRequestError) {
        setKey(newId())
        void reload()
      }
      setBusy(false)
    }
  }
  return (
    <>
      <Header onBack={onBack} title={sitter.name} />
      <Body hasFooter>
        <View style={box.card}>
          <Words style={text.strong}>{service.name}</Words>
          {service.about !== '' && <Words>{service.about}</Words>}
          {sitter.about !== '' && <Words>{sitter.about}</Words>}
          <Rating {...sitter} />
          <Line name="For" value={names} />
          <Line name="Days" value={wish.days.length === 1 ? dayName(wish.days[0]!) : `${wish.days.length}, from ${dayName(wish.days[0]!)}`} />
          <Line name="Time" value={service.kind === 'visit' ? wish.times.map(clockWords).join(', ') : `${clockWords(service.from)} to ${clockWords(service.to)}`} />
        </View>
        <View style={styles.group}>
          <SectionHead title={`About ${names}`} />
          {field('routine', 'How does a normal day go?', { maxLength: 2000, multiline: true, placeholder: 'A walk in the morning, then a nap by the window' })}
          {field('food', 'What and when does it eat?', { maxLength: 1000, multiline: true, placeholder: 'Dry food, one cup at 9' })}
          {field('medicine', 'Medicines and doses (optional)', { maxLength: 1000, multiline: true })}
        </View>
        <View style={styles.group}>
          <SectionHead title="To do at each visit" />
          <View style={styles.chips}>{[...new Set([...ideas, ...tasks])].map((name) => <Chip key={name} label={name} on={tasks.includes(name)} onPress={() => {
            setTasks((now) => (now.includes(name) ? now.filter((one) => one !== name) : [...now, name]))
            setErrors((now) => ({ ...now, tasks: '' }))
          }} />)}</View>
          <Field label="Something else" maxLength={120} onChangeText={setTask} onSubmitEditing={addTask} value={task} />
          {task.trim().length >= 2 && <TextLink label="Add it to the list" onPress={addTask} />}
          {errors.tasks ? <Words style={text.error}>{errors.tasks}</Words> : null}
          <Words style={text.small}>The sitter ticks each one and sends you a photo.</Words>
        </View>
        <View style={styles.group}>
          <SectionHead title="Your home" />
          {field('rooms', 'Which rooms may the sitter use?', { maxLength: 300, placeholder: 'Kitchen, hall and balcony' })}
          {field('houseRules', 'House rules (optional)', { maxLength: 1000, multiline: true })}
          <Words>{NO_VISITORS}</Words>
          <AccessFields error={errors.secret ?? ''} method={method} onMethod={setMethod} onSecret={(value) => set('secret', value)} secret={words.secret} />
        </View>
        <View style={styles.group}>
          <SectionHead title="If you cannot be reached" />
          {field('backupName', 'Who should the sitter call?', { autoComplete: 'off', maxLength: 80, placeholder: 'A neighbour or friend' })}
          {field('backupPhone', 'Their phone', { keyboardType: 'phone-pad', maxLength: 10 })}
        </View>
        <View style={styles.group}>
          <SectionHead title="In an emergency" />
          {field('vetName', 'Your vet or clinic', { maxLength: 120 })}
          {field('vetPhone', 'Phone of the vet', { keyboardType: 'phone-pad', maxLength: 10 })}
          {field('limit', 'The sitter may spend at the vet without asking (₹)', { keyboardType: 'number-pad', maxLength: 6 })}
          <Words style={text.small}>The sitter pays the vet and adds the receipt to your bill. For more than this, you are asked first.</Words>
          <Check label="My pet may be treated in an emergency" on={isAgreed} onChange={setAgreed} />
          {errors.isAgreed ? <Words style={text.error}>{errors.isAgreed}</Words> : null}
        </View>
        <View style={box.card}>
          <Line name={`${countWords(quote.visits, service.kind)} at ${rupees(quote.visitPaise)}`} value={rupees(quote.totalPaise)} />
          <Line name="Total" strong value={rupees(quote.totalPaise)} />
          <Words style={text.small}>
            You pay online after {sitter.name} accepts. Cancelling is free until {quote.freeCancelDays === 0 ? 'the start' : `${quote.freeCancelDays} ${quote.freeCancelDays === 1 ? 'day' : 'days'} before`}; later {oneOf(service.kind)}, {rupees(quote.visitPaise)}, is kept. What does not happen is given back.
          </Words>
        </View>
      </Body>
      <Footer problem={errors.all ?? ''}><Btn busy={busy} label={`Ask ${sitter.name} · ${rupees(quote.totalPaise)}`} onPress={() => void ask()} /></Footer>
    </>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12 },
  photo: { borderRadius: 14, height: 84, width: 84 },
  words: { flex: 1, gap: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  group: { gap: 12 },
  label: { color: k.sub, fontSize: 12.5, fontWeight: '600', marginBottom: 7 },
})
