/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { dayParts, farmAnimalNames, farmAnimals, farmOfferSchema, farmServiceKinds, farmServiceNames, farmVisitSchema, requestFarmVisitSchema } from '@shared/contracts/pet-care/livestock'
import type { DayPart, FarmAnimal, FarmOffer, FarmServiceKind, RequestFarmVisit } from '@shared/contracts/pet-care/livestock'
import { z } from 'zod'
import voice from '../../NativeVoice'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId, rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Helpline, PriceLines, herdWords, wishWords } from './LivestockParts'
import type { Again, FarmPlace } from './LivestockParts'
import { addDays, cancelWords, dayName, inForm, maskDate, problemsOf, showKm, toDay, today } from './model'
import { Body, Btn, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Photo, Photos, Pick, Press, SectionHead, Stars, TextLink, Words, box, icons, k, text } from './parts'
import { canPickPhoto, pickPhoto } from './photo'
import { whyOf } from './why'

const mic = require('../../images/mic.png') as number
const MAX_PHOTOS = 6
const offersSchema = z.array(farmOfferSchema)
const animalOptions = farmAnimals.map((one) => [one, farmAnimalNames[one]] as const)
const kindOptions = farmServiceKinds.map((one) => [one, farmServiceNames[one]] as const)
const partOptions = dayParts.map((one) => [one, `${one[0]!.toUpperCase()}${one.slice(1)}`] as const)
const yesNo = [['no', 'No'], ['yes', 'Yes']] as const

/** What the form asks for. The vet and the price are chosen on the next pages. */
export type Wanted = { kind: FarmServiceKind; ask: RequestFarmVisit }

/** The names of the fields inside "herd" and "wish" are what the form shows. */
/** Stands for the vet until one is chosen. It has the form that the check asks for. */
const NOT_YET = '00000000-0000-4000-8000-000000000000'
const wrongOf = (error: z.ZodError) =>
  problemsOf(error.issues.map(({ path, message }) => ({ message, path: [path[0] === 'herd' ? (path[1] ?? 'herd') : (path[0] ?? 'all')] })))

/** The animals, the problem, the time and the place. It stays open below the vets, so that nothing has to be typed again. */
export function AskForm({ again, user, address, onAddress, onBack, onNext }: FarmPlace & { again: Again | undefined; user: User; onBack: () => void; onNext: (wanted: Wanted) => void }) {
  const old = again?.visit
  // A follow-up is a new talk with the vet. Another vet gets the same words.
  const isSame = old !== undefined && !again?.isSameVet
  const [kind, setKind] = useState<FarmServiceKind>(old?.kind ?? 'health_visit')
  const [animal, setAnimal] = useState<FarmAnimal | undefined>(old?.herd.animal)
  const [values, setValues] = useState(() => {
    const day = (isSame ? old.wish?.day : old?.followUpOn) ?? ''
    return {
      count: old ? String(old.herd.count) : '', farmName: old?.herd.farmName ?? '', tags: old?.herd.tags.join(', ') ?? '', problem: isSame ? old.problem : '', day: day >= today() ? inForm(day) : '',
    }
  })
  const [photos, setPhotos] = useState<string[]>(isSame ? old.photos : [])
  const [isOutbreak, setOutbreak] = useState<boolean | undefined>(isSame ? old.isOutbreak : undefined)
  const [isUrgent, setUrgent] = useState(isSame ? old.isUrgent : false)
  const [isSoon, setSoon] = useState(isSame ? old.wish === null : true)
  const [part, setPart] = useState<DayPart | undefined>(isSame ? old.wish?.part : undefined)
  /** The farm of the last visit, until another address is picked. */
  const [oldAddress, setOldAddress] = useState(old?.address ?? undefined)
  const place = oldAddress ?? address
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'voice' | 'photo'>()
  const corrected = (...names: string[]) => setErrors((now) => ({ ...now, ...Object.fromEntries(names.map((name) => [name, ''])), all: '' }))
  const set = (name: keyof typeof values, value: string) => {
    setValues((now) => ({ ...now, [name]: value }))
    corrected(name)
  }

  const speak = async () => {
    setBusy('voice')
    const heard = await voice?.listen('Say what is wrong with the animals').catch(() => undefined)
    if (heard?.[0]) setValues((now) => ({ ...now, problem: [now.problem, heard[0]].filter(Boolean).join(' ') }))
    corrected('problem')
    setBusy(undefined)
  }
  const addPhoto = async (camera: boolean) => {
    setBusy('photo')
    corrected('photos', 'problem')
    try {
      const picked = await pickPhoto(camera, user)
      if (picked) setPhotos((now) => [...now, picked])
    } catch (e) {
      setErrors((now) => ({ ...now, photos: messageOf(e) }))
    }
    setBusy(undefined)
  }

  const isNow = isUrgent && isSoon
  const next = () => {
    const day = toDay(values.day)
    const checked = requestFarmVisitSchema.safeParse({
      address: place, herd: { animal, count: values.count.trim() ? Number(values.count) : undefined, farmName: values.farmName, tags: values.tags.split(',').map((tag) => tag.trim()).filter(Boolean) },
      isOutbreak, isUrgent, photos, problem: values.problem, wish: isNow ? null : { day, part },
      // Both are chosen on the next page. The server gets the real ones.
      expectedTotalPaise: 0, serviceId: NOT_YET,
    })
    const wrong = {
      ...(checked.success ? {} : wrongOf(checked.error)),
      ...(isNow ? {} : !day ? { wish: 'Choose a day.' } : day < today() ? { wish: 'This day is over.' } : !part ? { wish: 'Choose a part of the day.' } : {}),
      ...(isOutbreak === undefined ? { isOutbreak: 'Please answer this question.' } : {}),
      ...(place ? {} : { address: 'Choose where the animals are.' }),
      ...(!values.problem.trim() && !photos.length ? { problem: 'Say what is wrong or what you need, or add a photo.' } : {}),
    }
    if (!checked.success || Object.keys(wrong).length) return setErrors({ ...wrong, all: 'Please correct the fields above.' })
    setErrors({})
    onNext({ ask: checked.data, kind })
  }
  const days = Array.from({ length: 5 }, (_, i) => addDays(today(), i))
  return (
    <>
      <Header onBack={onBack} title={again?.isSameVet ? 'Next visit' : 'Ask for a farm visit'} />
      <Body hasFooter>
        <Pick label="What do you need?" onPick={setKind} options={kindOptions} value={kind} />
        <Pick error={errors.animal} label="Which animals?" onPick={(value) => {
          setAnimal(value)
          corrected('animal')
        }} options={animalOptions} value={animal} />
        <View style={styles.two}>
          <View style={styles.count}><Field error={errors.count ?? ''} keyboardType="number-pad" label="How many?" maxLength={6} onChangeText={(value) => set('count', value.replace(/\D/g, ''))} placeholder="12" value={values.count} /></View>
          <View style={box.fill}><Field error={errors.farmName ?? ''} label="Name of the farm or shed" maxLength={80} onChangeText={(value) => set('farmName', value)} value={values.farmName} /></View>
        </View>
        <Field error={errors.tags ?? ''} label="Tag numbers (optional), with commas" onChangeText={(value) => set('tags', value)} value={values.tags} />

        <Pick error={errors.isOutbreak} label="Did several animals fall ill or die within a few days?" onPick={(value) => {
          setOutbreak(value === 'yes')
          corrected('isOutbreak')
        }} options={yesNo} value={isOutbreak === undefined ? undefined : isOutbreak ? 'yes' : 'no'} />
        {isOutbreak && <Helpline />}
        {isOutbreak && <Words>You can still ask for a vet here.</Words>}

        <View style={styles.group}>
          <Field error={errors.problem ?? ''} label="What is wrong, or what do you need?" maxLength={2000} multiline onChangeText={(value) => set('problem', value)} placeholder="Two cows do not eat since yesterday" value={values.problem} />
          {voice && <Btn busy={busy === 'voice'} disabled={busy !== undefined} icon={mic} label="Speak instead" onPress={() => void speak()} tone="plain" />}
          <Words style={text.small}>Write in your own language. The vet reads exactly your words. {voice ? 'To speak in your own script, use the microphone of your keyboard.' : 'The microphone of your keyboard can write for you.'}</Words>
        </View>
        <View style={styles.group}>
          <Photos photos={photos} />
          {canPickPhoto && (busy === 'photo' ? <Words>Adding the photo…</Words> : (
            <View style={styles.links}>
              {photos.length < MAX_PHOTOS && <TextLink label="Take a photo" onPress={() => void addPhoto(true)} />}
              {photos.length < MAX_PHOTOS && <TextLink label="Choose from the gallery" onPress={() => void addPhoto(false)} />}
              {photos.length > 0 && <TextLink label="Remove the last one" onPress={() => setPhotos((now) => now.slice(0, -1))} tint={k.danger} />}
            </View>
          ))}
          {errors.photos ? <Words style={text.error}>{errors.photos}</Words> : null}
        </View>

        <View style={styles.group}>
          <SectionHead title="When?" />
          <Check about="The phone of the vet rings, and the vet has a short time to answer." label="This is urgent" on={isUrgent} onChange={(on) => {
            setUrgent(on)
            corrected('wish')
          }} />
          {isUrgent && <Check label="As soon as possible, any time" on={isSoon} onChange={(on) => {
            setSoon(on)
            corrected('wish')
          }} />}
          {!isNow && (
            <>
              <View style={styles.chips}>{days.map((day) => <Chip key={day} label={dayName(day)} on={toDay(values.day) === day} onPress={() => {
                set('day', inForm(day))
                corrected('wish')
              }} />)}</View>
              <Field keyboardType="number-pad" label="Or another day" maxLength={10} onChangeText={(value) => {
                set('day', maskDate(value))
                corrected('wish')
              }} placeholder="DD/MM/YYYY" value={values.day} />
              <Pick label="Part of the day" onPick={(value) => {
                setPart(value)
                corrected('wish')
              }} options={partOptions} value={part} />
              <Words style={text.small}>The vet answers with the exact time.</Words>
            </>
          )}
          {errors.wish ? <Words style={text.error}>{errors.wish}</Words> : null}
        </View>

        <View style={box.card}>
          <Words style={text.strong}>Where are the animals?</Words>
          {place && <Words>{[place.line, place.landmark, place.city].filter(Boolean).join(', ')}</Words>}
          <TextLink label={place ? 'Choose another address' : 'Choose the address'} onPress={() => {
            setOldAddress(undefined)
            corrected('address')
            onAddress()
          }} />
          {errors.address ? <Words style={text.error}>{errors.address}</Words> : null}
        </View>
        <Words style={text.small}>This is for care only. Animals are not bought or sold here.</Words>
      </Body>
      <Footer problem={errors.all ?? ''}><Btn disabled={busy !== undefined} label="See vets and prices" onPress={next} /></Footer>
    </>
  )
}

/** Who comes there, with all that it costs. After a visit the same vet is offered alone first. */
export function Vets({ wanted: { ask, kind }, sameVet, onPick, onBack }: { wanted: Wanted; sameVet: string | undefined; onPick: (offer: FarmOffer) => void; onBack: () => void }) {
  const [onlyVet, setOnlyVet] = useState(sameVet)
  const onAll = () => setOnlyVet(undefined)
  const { herd: { animal, count }, address: { location: { latitude, longitude } } } = ask
  const query = `latitude=${latitude}&longitude=${longitude}&animal=${animal}&count=${count}&kind=${kind}${onlyVet ? `&providerId=${onlyVet}` : ''}`
  const load = useCallback(() => api(`/pet-care/farm-offers?${query}`, offersSchema), [query])
  const { data, error, isLoading, reload } = useLoad(load)
  return (
    <>
      <Header onBack={onBack} title="Registered vets" />
      <Body>
        {ask.isOutbreak && <Helpline />}
        <Words>{farmServiceNames[kind]} for {herdWords(ask.herd)}, the nearest first.</Words>
        {error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : isLoading || !data ? <Loading /> : (
          <>
            {data.length === 0 && (onlyVet
              ? <Notice action={{ label: 'Show other vets', onPress: onAll }} body="This vet does not take such a visit right now." icon={icons.search} title="Not possible now" />
              : <Notice body="No registered vet comes to this place for these animals yet. Your nearest government veterinary hospital can help." icon={icons.search} title="Nobody found near you" />)}
            {data.map((offer) => (
              <Press accessibilityLabel={`${offer.provider.name}, ${rupees(offer.totalPaise)}`} key={offer.service.id} onPress={() => onPick(offer)} style={[box.card, styles.card]}>
                <Photo icon={icons.paw} style={styles.photo} uri={offer.provider.image} />
                <View style={styles.words}>
                  <Words style={text.strong}>{offer.provider.name}</Words>
                  <Words>{offer.provider.vetName}</Words>
                  <Words>{showKm(offer.distanceKm)} · about {offer.travelMinutes} min to you</Words>
                  {offer.provider.ratingCount > 0 ? <View style={box.row}><Stars value={offer.provider.rating} /><Words>{offer.provider.rating} ({offer.provider.ratingCount})</Words></View> : <Words>New here</Words>}
                  <Words>Visit {rupees(offer.visitFeePaise)}{offer.animalsPaise > 0 ? `, animals ${rupees(offer.animalsPaise)}` : ''}, travel {offer.travelPaise > 0 ? rupees(offer.travelPaise) : 'free'}</Words>
                  <Words style={text.strong}>{rupees(offer.totalPaise)} in all</Words>
                </View>
              </Press>
            ))}
            {onlyVet && data.length > 0 && <TextLink label="Show other vets too" onPress={onAll} />}
          </>
        )}
      </Body>
    </>
  )
}

/** The whole price and the rules, before anything is sent. */
export function LastLook({ wanted: { ask, kind }, offer, onBack, onDone }: { wanted: Wanted; offer: FarmOffer; onBack: () => void; onDone: (id: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [key, setKey] = useState(newId)
  const { provider, service } = offer
  const minutes = ask.isUrgent ? offer.urgentReplyMinutes : offer.replyMinutes
  const send = async () => {
    setBusy(true)
    setProblem('')
    try {
      const visit = await api('/pet-care/farm-visits', farmVisitSchema, { body: { ...ask, expectedTotalPaise: offer.totalPaise, serviceId: service.id }, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(visit.id)
    } catch (e) {
      const isPrice = e instanceof ApiRequestError && e.code === 'PRICE_CHANGED'
      setProblem(isPrice ? 'The price has changed. Go back to see the new one.' : whyOf(e))
      if (e instanceof ApiRequestError) setKey(newId())
      setBusy(false)
    }
  }
  return (
    <>
      <Header onBack={onBack} title={provider.name} />
      <Body hasFooter>
        {ask.isOutbreak && <Helpline />}
        <View style={box.card}>
          <Words style={text.strong}>{provider.vetName}</Words>
          <Words>Registration {provider.registrationNumber}, checked by us</Words>
          {provider.languages.length > 0 && <Words>Speaks {provider.languages.join(', ')}</Words>}
          {provider.about !== '' && <Words>{provider.about}</Words>}
          {service.about !== '' && <Words>{service.about}</Words>}
        </View>
        <View style={box.card}>
          <Line name="Visit" value={farmServiceNames[kind]} />
          <Line name="Animals" value={herdWords(ask.herd)} />
          <Line name="Farm" value={ask.herd.farmName} />
          <Line name="When" value={wishWords(ask.wish)} />
          <Line name="Way to you" value={`${showKm(offer.distanceKm)}, about ${offer.travelMinutes} min`} />
        </View>
        <View style={box.card}>
          <PriceLines count={ask.herd.count} price={offer} />
          <Line name="Total" strong value={rupees(offer.totalPaise)} />
          <Words style={text.small}>You pay online after the vet has confirmed, or in cash at the visit. Medicines the vet sells are not in this price.</Words>
          <Words style={text.small}>{cancelWords(offer.freeCancelHours, offer.travelPaise > 0 ? `the travel fee, ${rupees(offer.travelPaise)},` : '')} If the visit is not safe or nobody is there, the visit and travel fees are kept.</Words>
        </View>
        <Words>The vet has {minutes < 60 ? `${minutes} minutes` : minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'}`} to answer. Your phone number and address are shown only when the vet accepts.</Words>
      </Body>
      <Footer problem={problem}><Btn busy={busy} label={`Ask for ${rupees(offer.totalPaise)}`} onPress={() => void send()} /></Footer>
    </>
  )
}

const styles = StyleSheet.create({
  two: { flexDirection: 'row', gap: 10 },
  count: { width: 100 },
  group: { gap: 10 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { flexDirection: 'row', gap: 14 },
  photo: { borderRadius: 18, height: 96, width: 76 },
  words: { flex: 1, gap: 3 },
})
