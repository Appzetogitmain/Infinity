import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { slotsSchema } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import type { Address } from '@shared/contracts/addresses'
import { ApiRequestError } from '@shared/contracts/http'
import {
  MAX_DATE_CHANGES, NO_PHOTOS_BACK_BPS, SHOOT_PAY_HOURS, advanceOf, askShootSchema, photographerPageSchema, repeatMinutesOf, shootPlaceNames, shootSchema, shootStyleNames, shootStyles,
} from '@shared/contracts/pet-care/photography'
import type { PhotographerPage, ShootPackage, ShootStyle, ShootTerms } from '@shared/contracts/pet-care/photography'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { cancelWords, dayName, problemsOf, showClock, showDay, today } from './model'
import { Body, Btn, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Photo, Pick, SectionHead, Stars, TextLink, Words, box, icons, text } from './parts'
import { PackageLines, count } from './PhotographyParts'
import { DayChips } from './Provider'
import { whyOf } from './why'

const usePhotographer = (id: string) => {
  const load = useCallback(() => api(`/pet-care/photographers/${id}`, photographerPageSchema), [id])
  return useLoad(load, 0, `pet-care/photographer/${id}`)
}

/** Past work, packages and what others say. */
export function Photographer({ id, onBack, onAsk }: { id: string; onBack: () => void; onAsk: (packageId: string) => void }) {
  const { data, error, reload } = usePhotographer(id)
  const [style, setStyle] = useState<ShootStyle | 'any'>('any')
  if (!data) return <><Header onBack={onBack} title="Photographer" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { photographer, packages, portfolio, reviews } = data
  const fits = (one: { style: ShootStyle }) => style === 'any' || one.style === style
  const options = [['any', 'All'] as const, ...shootStyles.filter((one) => [...packages, ...portfolio].some((item) => item.style === one)).map((one) => [one, shootStyleNames[one]] as const)]
  const [work, offers] = [portfolio.filter(fits), packages.filter(fits)]
  return (
    <>
      <Header onBack={onBack} title={photographer.name} />
      <Body>
        <View style={box.card}>
          <View style={box.row}>{photographer.ratingCount > 0 ? <><Stars value={photographer.rating} /><Words>{photographer.rating} from {photographer.ratingCount}</Words></> : <Words>No reviews yet</Words>}</View>
          <Words>{[photographer.area, photographer.city].filter(Boolean).join(', ')}</Words>
          {photographer.about !== '' && <Words>{photographer.about}</Words>}
        </View>
        {options.length > 2 && <Pick label="Style" onPick={setStyle} options={options} value={style} />}
        <SectionHead title="Past work" />
        {work.length === 0 && <Words>There are no photos to show yet.</Words>}
        <View style={styles.grid}>
          {work.map((one) => (
            <View key={one.id} style={styles.work}>
              <Photo icon={icons.camera} style={styles.photo} uri={one.photo} />
              <Words style={text.small}>{one.words || `${shootStyleNames[one.style]}, ${shootPlaceNames[one.place].toLowerCase()}`}</Words>
            </View>
          ))}
        </View>
        <SectionHead title="Packages" />
        {offers.length === 0 && <Notice body="Try another style, or another photographer." icon={icons.camera} title="Nothing to book here now" />}
        {offers.map((one) => (
          <View key={one.id} style={box.card}>
            <Line name={one.name} strong value={rupees(one.pricePaise)} />
            <PackageLines item={one} />
            <Btn label="Choose a time" onPress={() => onAsk(one.id)} />
          </View>
        ))}
        {reviews.length > 0 && <SectionHead title="Reviews" />}
        {reviews.map((review) => (
          <View key={`${review.createdAt}${review.customerName}`} style={box.card}>
            <View style={box.between}><Words style={text.strong}>{review.customerName || 'A customer'}</Words><Stars value={review.rating} /></View>
            {review.comment !== '' && <Words>{review.comment}</Words>}
            <Words style={text.small}>{showDay(today(new Date(review.createdAt)))}</Words>
          </View>
        ))}
      </Body>
    </>
  )
}

type AskProps = { pet: PetDto; address: Address | undefined; onAddress: () => void; onBack: () => void; onDone: (id: string) => Promise<void> }
export function AskShoot({ id, packageId, ...props }: AskProps & { id: string; packageId: string }) {
  const { data, error, reload } = usePhotographer(id)
  const item = data?.packages.find((one) => one.id === packageId)
  if (data && item) return <AskForm {...props} item={item} onStale={() => void reload()} photographer={data.photographer} terms={data.terms} />
  return (
    <>
      <Header onBack={props.onBack} title="Photo session" />
      {data ? <Notice action={{ label: 'Go back', onPress: props.onBack }} body="Choose another one." title="This package is no longer there" /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
    </>
  )
}

const percent = (bps: number) => `${bps / 100}%`
const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [String(from + i), String(from + i)] as const)

/** Every rule that can cost or bring money, before anything is booked. */
const Rules = ({ item, terms }: { item: ShootPackage; terms: ShootTerms }) => (
  <View style={box.card}>
    <Words style={text.strong}>Good to know</Words>
    <Words>{cancelWords(terms.freeCancelHours, 'the advance')} The same counts when you do not come.</Words>
    {item.place === 'outdoor' && <Words>In bad weather you or the photographer can choose a new date for free until the start, {MAX_DATE_CHANGES} times in total.</Words>}
    <Words>If your pet does not take part, the photographer offers one short second try of {repeatMinutesOf(item.minutes)} minutes for free, or {percent(NO_PHOTOS_BACK_BPS)} of the price back, at most what you have paid. You decide if you agree.</Words>
    <Words>The previews come at most {count(item.deliveryDays, 'day')} after the session. The edited photos come at most {count(item.deliveryDays, 'day')} after you chose them.</Words>
    {terms.lateBps > 0 && <Words>For each day the photos are late you get {percent(terms.lateBps)} of the price back, up to {percent(terms.maxLateBps)}.</Words>}
    <Words>You can open the photos for {terms.keepDays} days. Then they are deleted.</Words>
  </View>
)

function AskForm({ item, photographer, terms, pet, address, onAddress, onBack, onDone, onStale }: AskProps & { item: ShootPackage; photographer: PhotographerPage['photographer']; terms: ShootTerms; onStale: () => void }) {
  const [day, setDay] = useState(today())
  const [startsAt, setStartsAt] = useState('')
  const [animals, setAnimals] = useState('1')
  const [people, setPeople] = useState('0')
  const [scares, setScares] = useState('')
  const [treatsAllowed, setTreats] = useState(false)
  const [isLightSensitive, setLight] = useState(false)
  const [allowsMarketing, setMarketing] = useState(false)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  // One key for one request: a second tap after a bad network does not book twice.
  const [key, setKey] = useState(newId)
  const load = useCallback(() => api(`/pet-care/shoot-packages/${item.id}/slots?day=${day}`, slotsSchema), [day, item.id])
  const slots = useLoad(load)
  const free = slots.isLoading ? undefined : slots.data
  const time = free?.includes(startsAt) ? startsAt : ''
  const isNervous = pet.temperament === 'nervous'
  const advancePaise = advanceOf(item.pricePaise, terms.advanceBps)

  const ask = async () => {
    if (!time) return setProblems({ all: 'Choose a time.' })
    if (item.place === 'home' && !address) return setProblems({ all: 'Choose where the photographer should come to.' })
    const to = address && { city: address.city, label: address.label, landmark: address.landmark, line: address.line, location: address.location, pincode: address.pincode }
    const form = askShootSchema.safeParse({
      address: item.place === 'home' ? to : null, allowsMarketing, animals: Number(animals), expectedTotalPaise: item.pricePaise, isLightSensitive, packageId: item.id, people: Number(people), petId: pet.id,
      scares, startsAt: time, treatsAllowed,
    })
    if (!form.success) return setProblems(problemsOf(form.error.issues))
    setBusy(true)
    setProblems({})
    try {
      const shoot = await api('/pet-care/shoots', shootSchema, { body: form.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(shoot.id)
    } catch (e) {
      setProblems({ all: whyOf(e) })
      // The server said no, so the next try is a new request. Without an answer it stays the same one.
      if (e instanceof ApiRequestError) {
        setKey(newId())
        if (e.code === 'NOT_FREE') void slots.reload()
        if (e.code === 'PRICE_CHANGED') onStale()
      }
      setBusy(false)
    }
  }
  const { all, ...others } = problems
  return (
    <>
      <Header onBack={onBack} title={item.name} />
      <Body hasFooter>
        <Words>For {pet.name}, by {photographer.name}</Words>
        <View style={box.card}><PackageLines item={item} /></View>
        {item.place === 'home' && (
          <View style={[box.card, box.row]}>
            <View style={box.fill}>
              <Words style={text.strong}>{address ? address.label || 'Address' : 'No address yet'}</Words>
              {address && <Words>{[address.line, address.city].filter(Boolean).join(', ')}</Words>}
              <Words style={text.small}>The photographer comes up to {photographer.homeRadiusKm} km.</Words>
            </View>
            <TextLink label={address ? 'Change' : 'Add'} onPress={onAddress} />
          </View>
        )}
        <View>
          <SectionHead title="When" />
          <DayChips day={day} days={terms.bookAheadDays + 1} onDay={setDay} />
          {!free ? (slots.error ? <Failed error={slots.error} onRetry={() => void slots.reload()} /> : <Loading />) : (
            <View style={styles.times}>
              {free.length === 0 && <Words>No free time on this day. Try the next one.</Words>}
              {free.map((at) => <Chip key={at} label={showClock(at)} on={at === time} onPress={() => setStartsAt(at)} />)}
            </View>
          )}
        </View>
        <Pick error={problems.animals} label="How many animals come?" onPick={setAnimals} options={upTo(1, item.maxAnimals)} value={animals} />
        {item.maxPeople > 0 && <Pick error={problems.people} label="How many people should be in the photos?" onPick={setPeople} options={upTo(0, item.maxPeople)} value={people} />}
        <SectionHead title={`About ${pet.name}`} />
        <Words>{pet.temperament ? `The profile says: ${pet.temperament}.` : 'The profile says nothing about the character yet.'} The photographer sees this.</Words>
        <Field error={problems.scares} label="What frightens your pet? (optional)" maxLength={500} multiline onChangeText={setScares} placeholder="Loud noise, strangers, other dogs" value={scares} />
        <Check label="The photographer may give treats" on={treatsAllowed} onChange={setTreats} />
        {isNervous ? <Words>{pet.name} is marked as nervous, so the photographer works without flash.</Words> : <Check about="The photographer then works without flash." label="Sensitive to bright light" on={isLightSensitive} onChange={setLight} />}
        <Check
          about="Off: nobody but you and the photographer sees the photos. On: the photographer may show some of them to other customers. You can take this back at any time."
          label="The photographer may show the photos as past work"
          on={allowsMarketing}
          onChange={setMarketing}
        />
        <Rules item={item} terms={terms} />
        <View style={box.card}>
          <Line name="Price" strong value={rupees(item.pricePaise)} />
          {advancePaise > 0 && <Line name="Advance, once accepted" value={rupees(advancePaise)} />}
          <Line name="Rest, once you chose the photos" value={rupees(item.pricePaise - advancePaise)} />
          <Words style={text.small}>You pay online only. {advancePaise > 0 ? `The advance is due within ${SHOOT_PAY_HOURS} hours after the photographer accepted, and always before the start.` : ''} The photos open when everything is paid.</Words>
        </View>
      </Body>
      <Footer problem={all ?? Object.values(others).join(' ')}>
        <Btn busy={busy} label={time ? `Ask for ${dayName(day)}, ${showClock(time)}` : 'Choose a time'} onPress={() => void ask()} />
      </Footer>
    </>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  work: { flexBasis: '47%', flexGrow: 1, gap: 4, maxWidth: '49%' },
  photo: { aspectRatio: 1, borderRadius: 14, width: '100%' },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
