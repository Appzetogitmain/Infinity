import { useCallback, useEffect, useState } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import type { Address } from '@shared/contracts/addresses'
import { ApiRequestError } from '@shared/contracts/http'
import { sizes } from '@shared/contracts/pet-care'
import type { Size } from '@shared/contracts/pet-care'
import { crateFor, isCrateBigEnough, isIntercity, requestTripSchema, tripOptionsSchema, tripQuoteSchema, tripSchema, waitChoices } from '@shared/contracts/pet-care/transport'
import type { AbsentPlan, TripSuggestion } from '@shared/contracts/pet-care/transport'
import { api } from '../../api'
import { iconOf, NewAddress } from '../../kit/Addresses'
import { useAddressBook } from '../../kit/addressBook'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Icon } from '../../ui'
import { DayChips } from './Provider'
import { driveWords, sizeWords, waitWords } from './TransportWords'
import type { FeatureProps } from './features'
import { cancelWords, dayName, halfHours, problemsOf, showClock, showTime, today } from './model'
import { Body, Btn, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Option, Pick, Press, SectionHead, TextLink, Words, box, icons, k, text } from './parts'
import { explained, whyOf } from './why'

/** The server wants 30 minutes. These are for reading the page. */
const LEAD = 35 * 60_000
/** Null: pet transport has no prices here yet. */
const fetchOptions = () =>
  api('/pet-care/trips/options', tripOptionsSchema).catch((e: unknown) => {
    if (e instanceof ApiRequestError && e.code === 'NO_PRICES') return null
    throw e
  })
const clean = ({ city, label, landmark, line, location, pincode }: Address): Address => ({ city, label, landmark, line, location, pincode })
const lineOf = ({ city, line }: Address) => [line, city].filter(Boolean).join(', ')

type Props = FeatureProps & { onDone: (id: string) => Promise<void> }

/** Asks for a trip. Drivers whose vehicle is checked for pets see it, and the first one who accepts comes. */
export function AskTrip({ address, onAddPet, onAddress, onBack, onDone, onPet, onPetId, pet, pets, user }: Props) {
  const { data: options, error: failed, reload } = useLoad(fetchOptions)
  const [choosing, setChoosing] = useState(false)
  const [drop, setDrop] = useState<Address>()
  const [isPlanned, setPlanned] = useState(false)
  const [day, setDay] = useState(today())
  const [picked, setPicked] = useState('')
  const [crate, setCrate] = useState<Size>()
  const [isOwnCarrier, setOwnCarrier] = useState(false)
  const [travelsAlong, setAlong] = useState(false)
  const [receiver, setReceiver] = useState({ name: '', phone: '' })
  const [plan, setPlan] = useState<AbsentPlan>('back')
  const [waitMinutes, setWait] = useState<(typeof waitChoices)[number]>(30)
  const [contact, setContact] = useState({ name: '', phone: '' })
  const [handlingNote, setNote] = useState('')
  const [hasPapers, setPapers] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  // The same trip sent again after a bad network keeps its key, so it is made once. A changed form is another trip.
  const [sent, setSent] = useState({ key: '', of: '' })
  const [opened] = useState(() => Date.now())

  const from = address?.location
  const to = drop?.location
  const ask = useCallback(
    async () => (options && from && to ? explained(api('/pet-care/trips/quote', tripQuoteSchema, { body: { drop: to, isOwnCarrier, pickup: from }, method: 'POST' })) : null),
    [from, isOwnCarrier, options, to],
  )
  const fare = useLoad(ask)
  const quote = fare.isLoading ? null : fare.data

  if (choosing) return <DropPages onBack={() => setChoosing(false)} onPick={(one) => { setDrop(one); setChoosing(false) }} user={user} />
  if (options === undefined) return <><Header onBack={onBack} title="Ask for a trip" />{failed ? <Failed error={failed} onRetry={() => void reload()} /> : <Loading />}</>
  if (!options || !pet) {
    return (
      <>
        <Header onBack={onBack} title="Ask for a trip" />
        <Notice {...(options ? { action: { label: 'Add your pet', onPress: onAddPet } } : {})} body={options ? 'The size of the crate and the vehicle depend on your pet.' : 'We are still looking for vehicles that are fit for pets in your city.'} title={options ? 'Who travels?' : 'Pet transport is not open here yet'} />
      </>
    )
  }

  const needed = crateFor(pet)
  const crateSize = crate && isCrateBigEnough(crate, needed) ? crate : needed
  const earliest = new Date(opened + LEAD)
  const times = halfHours(day, earliest, 0, 23.5)
  const time = isPlanned && times.includes(picked) ? picked : ''
  const needsPapers = address && drop ? isIntercity(address, drop) : false
  const suggestions = options.suggestions.filter(({ petId }) => petId === pet.id)
  const suggest = (one: TripSuggestion) => {
    setDrop(one.drop)
    setReceiver({ name: one.receiver.name, phone: one.receiver.phone.replace(/^\+91/, '') })
    const canPlan = one.startsAt !== null && new Date(one.startsAt) >= earliest
    setPlanned(canPlan)
    if (canPlan && one.startsAt) {
      setDay(today(new Date(one.startsAt)))
      setPicked(one.startsAt)
    }
  }

  const send = async () => {
    setProblem('')
    if (!address) return setProblem('Choose where we pick your pet up.')
    if (!drop) return setProblem('Choose where your pet goes.')
    if (isPlanned && !time) return setProblem('Choose a time.')
    if (!quote) return setProblem(fare.error ?? 'Wait for the price.')
    const checked = requestTripSchema.safeParse({
      crateSize, drop: clean(drop), expectedTotalPaise: quote.totalPaise, handlingNote, hasPapers, ifAbsent: { contact: plan === 'contact' ? contact : null, plan, waitMinutes },
      isOwnCarrier, petId: pet.id, pickup: clean(address), receiver, startsAt: isPlanned ? time : null, travelsAlong,
    })
    if (!checked.success) {
      // "receiver.name" and "ifAbsent.contact.phone" each have a field of their own.
      setErrors(problemsOf(checked.error.issues.map(({ message, path }) => ({ message, path: [path.map(String).join('.')] }))))
      return setProblem('Please check the fields marked in red.')
    }
    const of = JSON.stringify(checked.data)
    const key = sent.of === of ? sent.key : newId()
    setSent({ key, of })
    setErrors({})
    setBusy(true)
    try {
      const trip = await api('/pet-care/trips', tripSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(trip.id)
    } catch (e) {
      setProblem(whyOf(e))
      if (e instanceof ApiRequestError) {
        setSent({ key: '', of: '' })
        if (e.code === 'PRICE_CHANGED') void fare.reload()
      }
      setBusy(false)
    }
  }

  return (
    <>
      <Header onBack={onBack} title="Ask for a trip" />
      <Body hasFooter>
        {pets.length > 1 && (
          <View>
            <SectionHead title="Who travels?" />
            <View style={styles.chips}>{pets.map(({ id, name }) => <Chip key={id} label={name} on={id === pet.id} onPress={() => onPetId(id)} />)}</View>
          </View>
        )}
        {suggestions.map((one) => (
          <Press accessibilityLabel={`To ${one.name}, ${showTime(one.at)}`} accessibilityRole="button" key={one.id} onPress={() => suggest(one)} style={box.card}>
            <Words style={text.strong}>To {one.name}, {showTime(one.at)}</Words>
            <Words>{pet.name} is expected there. Tap to fill in the place and the time.</Words>
          </Press>
        ))}
        <PlaceCard action={address ? 'Change' : 'Add'} address={address} empty="Choose an address" onPress={onAddress} title="Pickup" />
        <PlaceCard action={drop ? 'Change' : 'Add'} address={drop} empty="Choose an address" onPress={() => setChoosing(true)} title="Drop" />
        <View>
          <SectionHead title="When?" />
          <Option label="As soon as possible" on={!isPlanned} onPress={() => setPlanned(false)} role="radio" />
          <Option label="At a time I choose" on={isPlanned} onPress={() => setPlanned(true)} role="radio" />
          {isPlanned && (
            <>
              <DayChips day={day} days={options.bookAheadDays + 1} onDay={setDay} />
              <View style={[styles.chips, styles.times]}>
                {times.length === 0 && <Words>No more times today. Try tomorrow.</Words>}
                {times.map((at) => <Chip key={at} label={showClock(at)} on={at === time} onPress={() => setPicked(at)} />)}
              </View>
            </>
          )}
        </View>
        <View>
          <SectionHead title="How does your pet travel?" />
          <Option label="In a crate of the driver" on={!isOwnCarrier} onPress={() => setOwnCarrier(false)} price={options.cratePaise ? rupees(options.cratePaise) : undefined} role="radio" />
          <Option label="In my own carrier" on={isOwnCarrier} onPress={() => setOwnCarrier(true)} role="radio" />
          <Pick error={errors.crateSize} label={isOwnCarrier ? 'Size of your carrier' : 'Size of the crate'} onPick={setCrate} options={sizes.filter((size) => isCrateBigEnough(size, needed)).map((size) => [size, sizeWords[size]] as const)} value={crateSize} />
          <Words style={text.small}>{pet.name} needs at least the size {sizeWords[needed].toLowerCase()}.{pet.weightGrams === null ? ' Add the weight to the profile, so that we can check it better.' : ''}</Words>
          {pet.weightGrams === null && <TextLink label="Add the weight" onPress={() => onPet(pet.id)} />}
        </View>
        <Check label="I travel along" on={travelsAlong} onChange={setAlong} />
        <View style={styles.fields}>
          <SectionHead title="Who receives your pet?" />
          <Field autoComplete="name" error={errors['receiver.name'] ?? ''} label="Name" maxLength={80} onChangeText={(name) => setReceiver((now) => ({ ...now, name }))} value={receiver.name} />
          <Field error={errors['receiver.phone'] ?? ''} keyboardType="phone-pad" label="Phone number" maxLength={10} onChangeText={(phone) => setReceiver((now) => ({ ...now, phone }))} value={receiver.phone} />
        </View>
        <View style={styles.fields}>
          <SectionHead title="If nobody is there" />
          <Pick label="The driver waits" onPick={(value) => setWait(Number(value) as typeof waitMinutes)} options={waitChoices.map((minutes) => [String(minutes), waitWords(minutes)] as const)} value={String(waitMinutes)} />
          <Option label="Then bring my pet back" on={plan === 'back'} onPress={() => setPlan('back')} role="radio" />
          <Option label="Then call a second contact" on={plan === 'contact'} onPress={() => setPlan('contact')} role="radio" />
          {plan === 'contact' && (
            <>
              <Field error={errors['ifAbsent.contact.name'] ?? ''} label="Name of the second contact" maxLength={80} onChangeText={(name) => setContact((now) => ({ ...now, name }))} value={contact.name} />
              <Field error={errors['ifAbsent.contact.phone'] ?? ''} keyboardType="phone-pad" label="Phone number of the second contact" maxLength={10} onChangeText={(phone) => setContact((now) => ({ ...now, phone }))} value={contact.phone} />
              <Words style={text.small}>The driver waits another {waitWords(waitMinutes)} for this person, and then brings your pet back.</Words>
            </>
          )}
        </View>
        <Field label="What should the driver know? (optional)" maxLength={500} multiline onChangeText={setNote} placeholder="Afraid of horns. Gets sick in curves." value={handlingNote} />
        {needsPapers && (
          <>
            <Check about="This trip goes to another city. You are responsible for the papers." label="I have the health papers of my pet with me" on={hasPapers} onChange={setPapers} />
            {errors.hasPapers ? <Words style={text.error}>{errors.hasPapers}</Words> : null}
          </>
        )}
        {quote && (
          <View style={box.card}>
            {quote.lines.map(({ amountPaise, name }) => <Line key={name} name={name} value={rupees(amountPaise)} />)}
            <Line name="Total" strong value={rupees(quote.totalPaise)} />
            <Words style={text.small}>
              About {driveWords(quote.minutes)} on the road.
              {quote.waitPaise > 0 ? ` Waiting is free for ${quote.freeWaitMinutes} minutes, then ${rupees(quote.waitPaise)} for each full 15 minutes.` : ''}
              {quote.backPaise > 0 ? ` If your pet has to be brought back, ${rupees(quote.backPaise)} is added.` : ''}
            </Words>
            <Words style={text.small}>
              You pay after a driver accepts, online or in cash. {isPlanned ? cancelWords(quote.freeCancelHours, quote.cancelFeePaise > 0 ? rupees(quote.cancelFeePaise) : '') : `Cancelling is free until 5 minutes after a driver accepts${quote.cancelFeePaise > 0 ? `; later ${rupees(quote.cancelFeePaise)} of a payment is kept` : ''}.`}
            </Words>
          </View>
        )}
        {from && to && !quote && (fare.error && !fare.isLoading ? <Words style={text.error}>{fare.error}</Words> : <Words>We work out the price.</Words>)}
      </Body>
      <Footer problem={problem}>
        <Btn busy={busy} disabled={!quote} label={quote ? `Ask for ${isPlanned ? (time ? `${dayName(day)}, ${showClock(time)}` : 'a trip') : 'now'} · ${rupees(quote.totalPaise)}` : !from || !to ? 'Choose the places' : fare.isLoading ? 'Working out the price' : 'No price for this trip'} onPress={() => void send()} />
      </Footer>
    </>
  )
}

function PlaceCard({ action, address, empty, onPress, title }: { action: string; address: Address | undefined; empty: string; onPress: () => void; title: string }) {
  return (
    <View style={[box.card, box.row]}>
      <View style={box.fill}>
        <Words style={text.small}>{title}</Words>
        <Words style={text.strong}>{address ? address.label || 'Address' : empty}</Words>
        {address && <Words>{lineOf(address)}</Words>}
      </View>
      <TextLink label={action} onPress={onPress} />
    </View>
  )
}

/** The saved addresses, and a new one. It is only the drop of this trip, so the address of the app stays as it is. */
function DropPages({ onBack, onPick, user }: { onBack: () => void; onPick: (address: Address) => void; user: FeatureProps['user'] }) {
  const book = useAddressBook(user.place)
  const [isNew, setNew] = useState(false)
  // The back button of the phone closes this page, not the whole form.
  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isNew) setNew(false)
      else onBack()
      return true
    })
    return () => button.remove()
  }, [isNew, onBack])
  if (!book) return <><Header onBack={onBack} title="Where does your pet go?" /><Loading /></>
  if (isNew) return <NewAddress back={() => setNew(false)} book={{ ...book, saveAddress: onPick }} />
  return (
    <>
      <Header onBack={onBack} title="Where does your pet go?" />
      <Body>
        <Btn icon={icons.plus} label="Another address" onPress={() => setNew(true)} />
        {book.addresses.map((one) => (
          <Press accessibilityLabel={`${one.label}, ${lineOf(one)}`} accessibilityRole="button" key={one.id} onPress={() => onPick(clean(one))} style={[box.card, box.row]}>
            <Icon size={20} source={iconOf(one.label)} tint={k.sub} />
            <View style={box.fill}>
              <Words style={text.strong}>{one.label || 'Address'}</Words>
              <Words>{lineOf(one)}</Words>
            </View>
          </Press>
        ))}
      </Body>
    </>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fields: { gap: 10 },
  times: { marginTop: 10 },
})
