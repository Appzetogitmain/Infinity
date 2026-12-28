import { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { bookingQuoteSchema, bookingSchema, providerPageSchema, slotsSchema, speciesNames, workOf } from '@shared/contracts/pet-care'
import type { Address } from '@shared/contracts/addresses'
import type { BookingQuote, PetDto, Place, ServiceDto } from '@shared/contracts/pet-care'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { addDays, cancelWords, dayName, placeWords, priceOf, showClock, showDay, today } from './model'
import { Body, Btn, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Option, Photo, Photos, Pick, SectionHead, Stars, StatusPill, TextLink, Words, box, icons, k, kindOf, text } from './parts'
import { canPickPhoto, pickPhoto } from './photo'
import { whyOf } from './why'

const usePage = (id: string) => {
  const load = useCallback(() => api(`/pet-care/providers/${id}`, providerPageSchema), [id])
  return useLoad(load, 0, `pet-care/provider/${id}`)
}

/** A clinic, groomer or trainer: who it is, what it costs, and what others say. */
export function Provider({ id, pet, onBack, onBook }: { id: string; pet: PetDto | undefined; onBack: () => void; onBook: (serviceId: string) => void }) {
  const { data, error, reload } = usePage(id)
  if (!data) return <><Header onBack={onBack} title="Partner" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { provider, services, reviews } = data
  const main = services.filter(({ isAddOn }) => !isAddOn)
  const assessment = main.find((one) => one.type === 'assessment' && (!pet || priceOf(one.prices, pet)))
  const isTooHard = provider.works.includes('training') && pet?.temperament === 'aggressive' && !provider.takesAggressive
  return (
    <>
      <Header onBack={onBack} title={provider.name} />
      <Body>
        {provider.image || provider.photos.length ? <Photo icon={icons.paw} style={styles.cover} uri={provider.image || provider.photos[0]!} /> : null}
        <Photos photos={provider.photos} />
        <View style={box.card}>
          <View style={box.between}>
            <View style={box.row}>{provider.ratingCount > 0 ? <><Stars value={provider.rating} /><Words>{provider.rating} from {provider.ratingCount}</Words></> : <Words>No reviews yet</Words>}</View>
            <StatusPill label={provider.isOpenNow ? 'Open now' : 'Closed now'} tone={provider.isOpenNow ? 'done' : 'live'} />
          </View>
          {provider.registration && <Line name={provider.registration.vetName} value={`Reg. ${provider.registration.number}`} />}
          <Words>{[provider.addressLine, provider.area, provider.city].filter(Boolean).join(', ')}</Words>
          <Words>Works with: {provider.species.map((kind) => speciesNames[kind].toLowerCase()).join(', ')}</Words>
          {provider.languages.length > 0 && <Words>Speaks: {provider.languages.join(', ')}</Words>}
          {provider.homeRadiusKm > 0 && <Words>Comes to homes within {provider.homeRadiusKm} km</Words>}
          {provider.about !== '' && <Words>{provider.about}</Words>}
        </View>
        {provider.works.includes('training') && provider.takesAggressive && <Words>This trainer has experience with aggressive animals.</Words>}
        <SectionHead title={pet ? `Services for ${pet.name}` : 'Services'} />
        {isTooHard && <Notice body={`${pet.name} is marked as aggressive. Please choose a trainer with experience of such animals. The list of trainers shows them.`} icon={icons.shield} title="Not the right trainer" />}
        {main.length === 0 && <Notice body="This partner takes no new bookings right now." title="Nothing to book" />}
        {main.map((service) => {
          const price = pet && priceOf(service.prices, pet)
          // Without a pet the exact price is not known yet.
          const from = pet ? 0 : Math.min(...service.prices.map(({ pricePaise }) => pricePaise))
          const isLesson = service.type === 'lesson'
          return (
            <View key={service.id} style={box.card}>
              <Line name={service.name} strong value={isLesson ? '' : price ? rupees(price.pricePaise) : from > 0 && Number.isFinite(from) ? `From ${rupees(from)}` : ''} />
              {service.about !== '' && <Words>{service.about}</Words>}
              <Words>{price ? `${price.minutes} minutes · ` : ''}{service.places.map((place) => placeWords[place]).join(' · ')}</Words>
              {service.needsVaccination && <Words style={text.small}>Needs a valid vaccination</Words>}
              {isTooHard && workOf[service.type] === 'training' ? null
              : isLesson ? (
                <>
                  <Words>Lessons come with a plan. After the assessment the trainer writes it, with the number of lessons and the price of all of them.</Words>
                  {assessment && <Btn label="Book an assessment first" onPress={() => onBook(assessment.id)} tone="plain" />}
                </>
              )
              : price || !pet ? <Btn label={`Book ${service.name}`} onPress={() => onBook(service.id)} /> : <Words style={text.small}>Not done for a {kindOf(pet.species)} of this size.</Words>}
            </View>
          )
        })}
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

/** Chooses the extras, place and time, and sends the booking. */
export function Book({ id, serviceId, pet, user, address, onAddress, onBack, onDone, onPet }: {
  id: string
  serviceId: string
  pet: PetDto
  user: User
  address: Address | undefined
  onAddress: () => void
  onBack: () => void
  onDone: (id: string) => Promise<void>
  onPet: () => void
}) {
  const { data, error, reload } = usePage(id)
  const service = data?.services.find((one) => one.id === serviceId)
  if (!data || !service) {
    return (
      <>
        <Header onBack={onBack} title="Book" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : data ? <Notice action={{ label: 'Go back', onPress: onBack }} body="Choose another one." title="This service is no longer there" /> : <Loading />}
      </>
    )
  }
  // The pet may have been added only now.
  if (!priceOf(service.prices, pet)) {
    return <><Header onBack={onBack} title={service.name} /><Notice action={{ label: 'See the other services', onPress: onBack }} body={`${data.provider.name} does not do this for a ${kindOf(pet.species)} of this size.`} icon={icons.paw} title={`Not for ${pet.name}`} /></>
  }
  return <BookForm address={address} extras={data.services.filter(({ isAddOn }) => isAddOn)} onAddress={onAddress} onBack={onBack} onDone={onDone} onPet={onPet} pet={pet} providerId={id} providerName={data.provider.name} service={service} user={user} />
}

const none: ServiceDto[] = []
/** With a plan it books one of its lessons, which are paid already. */
export function BookForm({ providerId, providerName, service, extras = none, plan, pet, user, address, onAddress, onBack, onDone, onPet }: {
  providerId: string
  providerName: string
  service: ServiceDto
  extras?: ServiceDto[]
  plan?: { packId: string; endsOn: string } | undefined
  pet: PetDto
  user: User
  address: Address | undefined
  onAddress: () => void
  onBack: () => void
  onDone: (id: string) => Promise<void>
  onPet: () => void
}) {
  const [place, setPlace] = useState<Place>(service.places[0]!)
  const [addOnIds, setAddOnIds] = useState<string[]>([])
  const [day, setDay] = useState(today())
  const [startsAt, setStartsAt] = useState('')
  const [reason, setReason] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [shareHealth, setShareHealth] = useState(false)
  const [quote, setQuote] = useState<{ of: string; data?: BookingQuote; error?: string }>()
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState<'book' | 'photo'>()
  // One key for one booking: a second tap after a bad network does not book twice.
  const [key, setKey] = useState(newId)
  const usable = extras.filter((extra) => extra.places.includes(place) && priceOf(extra.prices, pet))
  const chosen = addOnIds.filter((one) => usable.some((extra) => extra.id === one))
  const path = `/pet-care/providers/${providerId}`

  const asked = JSON.stringify({ addOnIds: chosen, petId: pet.id, place, serviceId: service.id })
  const isPlanned = plan !== undefined
  useEffect(() => {
    if (isPlanned) return undefined
    let isOld = false
    api(`${path}/quote`, bookingQuoteSchema, { body: JSON.parse(asked) as object, method: 'POST' }).then(
      (answer) => isOld || setQuote({ data: answer, of: asked }),
      (e: unknown) => isOld || setQuote({ error: whyOf(e), of: asked })
    )
    return () => {
      isOld = true
    }
  }, [asked, isPlanned, path])
  const price = quote?.of === asked ? quote : undefined
  const minutes = plan ? priceOf(service.prices, pet)?.minutes : price?.data?.minutes
  const totalPaise = plan ? 0 : price?.data?.totalPaise
  const isAssessment = service.type === 'assessment'
  const isTraining = isAssessment || service.type === 'lesson'
  const isUnfit = plan !== undefined && minutes === undefined

  const loadSlots = useCallback(() => (minutes ? api(`${path}/slots?day=${day}&place=${place}&minutes=${minutes}`, slotsSchema) : new Promise<string[]>(() => undefined)), [day, minutes, path, place])
  const slots = useLoad(loadSlots)
  const free = slots.isLoading ? undefined : slots.data
  const time = free?.includes(startsAt) ? startsAt : ''

  const addPhoto = async (camera: boolean) => {
    setBusy('photo')
    setProblem('')
    try {
      const photo = await pickPhoto(camera, user)
      if (photo) setPhotos((now) => [...now, photo])
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy(undefined)
  }
  const book = async () => {
    if (totalPaise === undefined) return
    if (!time) return setProblem('Choose a time.')
    if (place !== 'center' && !address) return setProblem('Choose where the partner should come to.')
    if (isAssessment && reason.trim().length < 3) return setProblem('Write what the trainer should work on.')
    setBusy('book')
    setProblem('')
    try {
      const to = address && { city: address.city, label: address.label, landmark: address.landmark, line: address.line, location: address.location, pincode: address.pincode }
      const booking = await api(`${path}/bookings`, bookingSchema, {
        body: { addOnIds: chosen, address: place === 'center' ? null : to, expectedTotalPaise: totalPaise, packId: plan?.packId ?? null, petId: pet.id, photos, place, reason, serviceId: service.id, shareHealth, startsAt: time },
        headers: { 'Idempotency-Key': key },
        method: 'POST',
      })
      await onDone(booking.id)
    } catch (e) {
      setProblem(whyOf(e))
      // The server said no, so the next try is a new booking. Without an answer it stays the same one.
      if (e instanceof ApiRequestError) {
        setKey(newId())
        if (e.code === 'NOT_FREE') void slots.reload()
        if (e.code === 'PRICE_CHANGED') setQuote(undefined)
      }
      setBusy(undefined)
    }
  }
  const needsVaccination = [service, ...usable.filter((extra) => chosen.includes(extra.id))].some((one) => one.needsVaccination) && (!pet.nextVaccination || pet.nextVaccination.isOverdue)

  return (
    <>
      <Header onBack={onBack} title={service.name} />
      <Body hasFooter>
        <Words>For {pet.name}, by {providerName}</Words>
        {needsVaccination && (
          <View style={styles.warn}>
            <Words style={text.strong}>A valid vaccination is needed</Words>
            <Words>Write it down on the page of {pet.name}, then come back here.</Words>
            <TextLink label={`Open ${pet.name}`} onPress={onPet} />
          </View>
        )}
        {service.places.length > 1 && <Pick label="Where" onPick={setPlace} options={service.places.map((one) => [one, placeWords[one]] as const)} value={place} />}
        {place !== 'center' && (
          <View style={[box.card, box.row]}>
            <View style={box.fill}>
              <Words style={text.strong}>{address ? address.label || 'Address' : 'No address yet'}</Words>
              {address && <Words>{[address.line, address.city].filter(Boolean).join(', ')}</Words>}
            </View>
            <TextLink label={address ? 'Change' : 'Add'} onPress={onAddress} />
          </View>
        )}
        {usable.length > 0 && (
          <View>
            <SectionHead title="Add to it" />
            {usable.map((extra) => (
              <Option
                key={extra.id}
                label={extra.name}
                on={chosen.includes(extra.id)}
                onPress={() => setAddOnIds((now) => (now.includes(extra.id) ? now.filter((one) => one !== extra.id) : [...now, extra.id]))}
                price={rupees(priceOf(extra.prices, pet)!.pricePaise)}
                role="checkbox"
              />
            ))}
          </View>
        )}
        <View>
          <SectionHead title="When" />
          <DayChips day={day} days={plan ? daysUntil(plan.endsOn) : 14} onDay={setDay} />
          {price?.error || isUnfit ? null : !free && !slots.error ? <Loading /> : slots.error && !free ? <Failed error={slots.error} onRetry={() => void slots.reload()} /> : (
            <View style={styles.times}>
              {free?.length === 0 && <Words>No free time on this day. Try the next one.</Words>}
              {free?.map((at) => <Chip key={at} label={showClock(at)} on={at === time} onPress={() => setStartsAt(at)} />)}
            </View>
          )}
        </View>
        <Field
          label={isAssessment ? 'What should the trainer work on?' : 'What should they know? (optional)'}
          maxLength={500}
          multiline
          onChangeText={setReason}
          placeholder={isAssessment ? 'What your pet does, when it happens, and what you want to reach' : isTraining ? 'How the homework went' : 'What you noticed, or how the haircut should look'}
          value={reason}
        />
        <Photos photos={photos} />
        {canPickPhoto && photos.length < 6 && (
          <View style={box.row}>
            <View style={box.fill}><Btn busy={busy === 'photo'} icon={icons.camera} label="Camera" onPress={() => void addPhoto(true)} tone="plain" /></View>
            <View style={box.fill}><Btn busy={busy === 'photo'} icon={icons.gallery} label="Gallery" onPress={() => void addPhoto(false)} tone="plain" /></View>
          </View>
        )}
        <Check about={`Vaccinations, allergies and medicines${isTraining ? ', and how trial days in a daycare went' : ''}, until 30 days after the visit. You can stop it at any time on the page of your pet.`} label={`Let ${providerName} read ${pet.name}'s health records`} on={shareHealth} onChange={setShareHealth} />
        {plan && (
          <View style={box.card}>
            <Line name="1 lesson" strong value="Paid with your plan" />
            <Words style={text.small}>You can cancel a lesson for free until it starts. If you miss it without cancelling, it can be used up.</Words>
          </View>
        )}
        {price?.data && (
          <View style={box.card}>
            {price.data.lines.map((line, i) => <Line key={i} name={line.name} value={rupees(line.amountPaise)} />)}
            <Line name="Total" strong value={rupees(price.data.totalPaise)} />
            <Words style={text.small}>You pay after they confirm, online or in cash. {cancelWords(price.data.freeCancelHours, price.data.visitFeePaise > 0 ? rupees(price.data.visitFeePaise) : '')}</Words>
          </View>
        )}
      </Body>
      <Footer problem={problem || price?.error || (isUnfit ? `This lesson has no length for ${pet.name} any more. Please call the trainer.` : '')}>
        <Btn busy={busy === 'book'} disabled={minutes === undefined || totalPaise === undefined || needsVaccination} label={time ? `Ask for ${dayName(day)}, ${showClock(time)}` : 'Choose a time'} onPress={() => void book()} />
      </Footer>
    </>
  )
}

/** No more days than the plan still has. */
const daysUntil = (endsOn: string) => Math.max(1, Math.min(14, Math.round((Date.parse(endsOn) - Date.parse(today())) / 86_400_000) + 1))

export function DayChips({ day, days, onDay }: { day: string; days: number; onDay: (day: string) => void }) {
  return (
    <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
      {Array.from({ length: days }, (_, i) => addDays(today(), i)).map((one) => <Chip key={one} label={dayName(one)} on={one === day} onPress={() => onDay(one)} />)}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  cover: { borderRadius: 22, height: 180, width: '100%' },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  warn: { backgroundColor: k.tint, borderRadius: 18, gap: 4, padding: 14 },
})
