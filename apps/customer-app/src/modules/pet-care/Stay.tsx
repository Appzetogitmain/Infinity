import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { vaccineNames, workNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { requestStaySchema, stayOfferSchema, staySchema } from '@shared/contracts/pet-care/stays'
import type { StayDto, StayKind, StayOffer } from '@shared/contracts/pet-care/stays'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import type { Point } from '../../places'
import { Cover } from './Cover'
import { addDays, appetiteWords, energyWords, inForm, maskDate, nightWords, problemsOf, showDay, showDays, showKm, showTime, stayCancelWords, stayStep, staySteps, stayWords, toDay, toPaise, today } from './model'
import { ONLINE, PayWith, freeOf, unitWords, usePacksFor } from './PacksParts'
import { Body, Btn, CancelSheet, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Photo, Photos, Pick, Press, SectionHead, Sheet, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet, cancelReasons } from './sheets'
import { whyOf } from './why'

const offersSchema = z.array(stayOfferSchema)
export type StayDays = { firstDay: string; lastDay: string }

/** Who is free. Asked again when the pet changes, because a new vaccination can make a space possible. */
function useOffers(kind: StayKind, pet: PetDto | undefined, { firstDay, lastDay }: StayDays, near: Point | undefined) {
  const place = near ? `&latitude=${near.latitude}&longitude=${near.longitude}` : ''
  const query = `&kind=${kind}&firstDay=${firstDay}&lastDay=${kind === 'daycare' ? firstDay : lastDay}${place}`
  const load = useCallback(() => api(`/pet-care/stays/search?${pet ? `petId=${pet.id}` : ''}${query}`, offersSchema), [pet, query])
  return useLoad(load, 0, `pet-care/stays/${pet?.id ?? ''}${query}`)
}
/** "tomorrow, 9:00 am", inside a sentence. */
const inWords = (at: string) => showTime(at).replace(/^T/, 't')
const open = (url: string) => void Linking.openURL(url).catch(() => undefined)

/** Boarding or daycare: the days first, then who is free. */
export function FindStay({ kind, pets, pet, near, days, onDays, onPetId, onPet, onBack, onOpen }: {
  kind: StayKind
  pets: PetDto[]
  pet: PetDto | undefined
  near: Point | undefined
  days: StayDays
  onDays: (days: StayDays) => void
  onPetId: (id: string) => void
  onPet: () => void
  onBack: () => void
  onOpen: (offer: StayOffer) => void
}) {
  const [typed, setTyped] = useState({ firstDay: inForm(days.firstDay), lastDay: inForm(days.lastDay) })
  const nights = Math.round((Date.parse(days.lastDay) - Date.parse(days.firstDay)) / 86_400_000)
  const firstDay = toDay(typed.firstDay)
  const lastDay = toDay(typed.lastDay)
  const wrong = {
    firstDay: !firstDay ? 'Write the day as day/month/year.' : firstDay <= today() ? 'Choose a day from tomorrow on.' : '',
    lastDay: !lastDay ? 'Write the day as day/month/year.' : firstDay && lastDay <= firstDay ? 'The pickup is after the first day.' : '',
  }
  const isDaycare = kind === 'daycare'
  const isWrong = wrong.firstDay !== '' || (!isDaycare && wrong.lastDay !== '')
  const type = (name: keyof StayDays, value: string) => {
    const next = { ...typed, [name]: maskDate(value) }
    setTyped(next)
    const [first, last] = [toDay(next.firstDay), toDay(next.lastDay)]
    if (first && first > today() && (isDaycare || (last && last > first))) onDays({ firstDay: first, lastDay: last && last > first ? last : addDays(first, 1) })
  }
  const stay = (count: number) => {
    const first = firstDay && firstDay > today() ? firstDay : days.firstDay
    const next = { firstDay: first, lastDay: addDays(first, count) }
    setTyped({ firstDay: inForm(next.firstDay), lastDay: inForm(next.lastDay) })
    onDays(next)
  }
  return (
    <>
      <Header onBack={onBack} title={isDaycare ? 'Daycare' : 'Boarding'} />
      <Body>
        {isDaycare
          ? <Cover about="A checked place to play and rest, and home in the evening" picture="daycare" title="A good day while you work" />
          : <Cover about="A checked home or hostel, with a photo of your pet each day" picture="boarding" title="Travel without worry" />}
        {pet && pets.length > 1 && <Pick label="For" onPick={onPetId} options={pets.map(({ id, name }) => [id, name] as const)} value={pet.id} />}
        <View style={box.row}>
          <View style={box.fill}><Field error={typed.firstDay.length === 10 ? wrong.firstDay : ''} keyboardType="number-pad" label={isDaycare ? 'Day' : 'First day'} maxLength={10} onChangeText={(value) => type('firstDay', value)} placeholder="DD/MM/YYYY" value={typed.firstDay} /></View>
          {!isDaycare && <View style={box.fill}><Field error={typed.lastDay.length === 10 ? wrong.lastDay : ''} keyboardType="number-pad" label="Pickup" maxLength={10} onChangeText={(value) => type('lastDay', value)} placeholder="DD/MM/YYYY" value={typed.lastDay} /></View>}
        </View>
        {!isDaycare && <View style={styles.chips}>{[1, 2, 3, 7, 14].map((count) => <Chip key={count} label={nightWords(count)} on={!isWrong && count === nights} onPress={() => stay(count)} />)}</View>}
        {isWrong ? <Words>{isDaycare ? 'Enter the day' : 'Enter both days'} to see who is free.</Words> : <Offers kind={kind} days={days} near={near} onOpen={onOpen} onPet={onPet} pet={pet} />}
      </Body>
    </>
  )
}

function Offers({ kind, pet, days, near, onOpen, onPet }: { kind: StayKind; pet: PetDto | undefined; days: StayDays; near: Point | undefined; onOpen: (offer: StayOffer) => void; onPet: () => void }) {
  const { data, error, isLoading, reload } = useOffers(kind, pet, days, near)
  if (error && !isLoading) return <Failed error={error} onRetry={() => void reload()} />
  if (isLoading || !data) return <Loading />
  if (!data.length) return <Notice body={`No space near you ${pet ? `fits ${pet.name}` : 'is free'} on ${kind === 'daycare' ? 'this day. Try another one.' : 'all of these days. Try other days.'}`} icon={icons.search} title="Nothing free" />
  const missing = data.every(({ quote }) => quote.missingVaccines.length > 0) ? data[0]!.quote.missingVaccines : []
  return (
    <>
      {pet && missing.length > 0 && <MissingVaccines missing={missing} onPet={onPet} pet={pet} />}
      {data.map((offer) => (
        <Press accessibilityLabel={`${offer.space.name} at ${offer.provider.name}`} key={offer.space.id} onPress={() => onOpen(offer)} style={[box.card, styles.card]}>
          <Photo icon={icons.paw} style={styles.photo} uri={offer.space.photos[0] ?? offer.provider.image} />
          <View style={styles.words}>
            <Words style={text.strong}>{offer.provider.name}</Words>
            <Words>{offer.space.name}</Words>
            <Words>{[offer.provider.distanceKm === null ? '' : showKm(offer.provider.distanceKm), offer.provider.area || offer.provider.city].filter(Boolean).join(' · ')}</Words>
            {offer.provider.ratingCount > 0 ? <View style={box.row}><Stars value={offer.provider.rating} /><Words>{offer.provider.rating} ({offer.provider.ratingCount})</Words></View> : <Words>New here</Words>}
            <Words style={text.strong}>{rupees(offer.quote.totalPaise)} for {nightWords(offer.quote.nights, kind)}</Words>
            {offer.quote.isTrial && <Words>The first day here is a trial</Words>}
          </View>
        </Press>
      ))}
    </>
  )
}

const MissingVaccines = ({ pet, missing, onPet }: { pet: PetDto; missing: StayOffer['quote']['missingVaccines']; onPet: () => void }) => (
  <View style={styles.warn}>
    <Words style={text.strong}>A vaccination is missing</Words>
    <Words>{pet.name} needs one that is still valid then: {missing.map((one) => vaccineNames[one]).join(', ')}. The partner looks at the paper too.</Words>
    <TextLink label={`Add it to ${pet.name}`} onPress={onPet} />
  </View>
)

/** What the partner has to know, and what may happen in an emergency. */
export function AskStay({ offer, days, pet, near, onPet, onBack, onDone }: { offer: StayOffer; days: StayDays; pet: PetDto; near: Point | undefined; onPet: () => void; onBack: () => void; onDone: (id: string) => Promise<void> }) {
  const { data: offers } = useOffers(offer.space.kind, pet, days, near)
  const { provider, space, quote } = offers?.find((one) => one.space.id === offer.space.id) ?? offer
  const isDaycare = space.kind === 'daycare'
  const { packs, error: packsError, isLoading: isAskingPacks, reload: reloadPacks } = usePacksFor({ day: days.firstDay, isDaycare, petId: pet.id, spaceId: space.id })
  /** Someone who has paid a pack uses it, unless they choose to pay. */
  const [way, setWay] = useState('')
  const pack = way === ONLINE ? undefined : (packs.find(({ id }) => id === way) ?? packs[0])
  const totalPaise = pack ? 0 : quote.totalPaise
  const [words, setWords] = useState({ foodPlan: '', limit: '5000', medicine: '', name: '', note: '', phone: '', vetName: '', vetPhone: '' })
  const [mayCollect, setMayCollect] = useState(true)
  const [isAgreed, setAgreed] = useState(false)
  const [shareHealth, setShareHealth] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(newId)
  const field = (name: keyof typeof words, label: string, more: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field label={label} value={words[name]} {...more} onChangeText={(next) => {
      setWords((now) => ({ ...now, [name]: next }))
      setErrors((now) => ({ ...now, [name]: '', all: '' }))
    }} {...(errors[name] ? { error: errors[name] } : {})} />
  )
  const ask = async () => {
    const limitPaise = toPaise(words.limit)
    const checked = requestStaySchema.safeParse({
      firstDay: days.firstDay, lastDay: isDaycare ? days.firstDay : days.lastDay, contacts: [{ isBackup: true, mayCollect, name: words.name, phone: words.phone }], emergency: { isAgreed, limitPaise, vetName: words.vetName, vetPhone: words.vetPhone },
      expectedTotalPaise: totalPaise, foodPlan: words.foodPlan, medicine: words.medicine, note: words.note, packId: pack?.id ?? null, petId: pet.id, shareHealth, spaceId: space.id,
    })
    if (!checked.success) {
      // The names of the fields inside "contacts" and "emergency" are at the end of the path.
      const wrong = problemsOf(checked.error.issues.map(({ path, message }) => ({ message, path: [path.at(-1) ?? 'all'] })))
      return setErrors({ ...wrong, ...(limitPaise === undefined ? { limit: 'Enter an amount in rupees. 0 if they must always ask.' } : {}), all: 'Please correct the fields above.' })
    }
    setBusy(true)
    setErrors({})
    try {
      const stay = await api(`/pet-care/providers/${provider.id}/stays`, staySchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone(stay.id)
    } catch (e) {
      setErrors({ all: whyOf(e) })
      if (e instanceof ApiRequestError) setKey(newId())
      // The pack may be used up or have ended meanwhile.
      if (pack) reloadPacks()
      setBusy(false)
    }
  }
  const isBlocked = quote.missingVaccines.length > 0
  // The pet may have been added only now, or somebody else was faster.
  if (offers && !offers.some((one) => one.space.id === space.id)) {
    return <><Header onBack={onBack} title={provider.name} /><Notice action={{ label: 'See other places', onPress: onBack }} body={`${space.name} has no space for ${pet.name} on these days.`} icon={icons.paw} title="Not free for your pet" /></>
  }
  return (
    <>
      <Header onBack={onBack} title={provider.name} />
      <Body hasFooter>
        <Photos photos={[...space.photos, provider.image, ...provider.photos].filter(Boolean)} />
        <View style={box.card}>
          <Words style={text.strong}>{space.name}</Words>
          {space.about !== '' && <Words>{space.about}</Words>}
          {provider.about !== '' && <Words>{provider.about}</Words>}
          <Line name="Bring your pet" value={showDay(days.firstDay)} />
          <Line name="Pick it up" value={showDay(isDaycare ? days.firstDay : days.lastDay)} />
          <Line name="Open for this" value={`${space.opensAt} to ${space.closesAt}`} />
        </View>
        {quote.isTrial && (
          <View style={box.card}>
            <Words style={text.strong}>The first day is a trial</Words>
            <Words>The partner sees how {pet.name} gets on with the others. You can book more days once it goes well.</Words>
          </View>
        )}
        {isBlocked && <MissingVaccines missing={quote.missingVaccines} onPet={onPet} pet={pet} />}
        <View style={styles.group}>
          <SectionHead title={`About ${pet.name}`} />
          {field('foodPlan', 'What and when does it eat?', { maxLength: 1000, multiline: true, placeholder: 'Dry food, one cup at 8 and at 7' })}
          {field('medicine', 'Medicines and doses (optional)', { maxLength: 1000, multiline: true })}
          {field('note', 'Anything else (optional)', { maxLength: 1000, multiline: true, placeholder: 'Sleeps with his blanket' })}
          <Check about="Vaccinations, allergies and medicines, until 30 days after the stay." label="Let the partner read the health records" on={shareHealth} onChange={setShareHealth} />
        </View>
        <View style={styles.group}>
          <SectionHead title="If you cannot be reached" />
          {field('name', 'Who should we call?', { autoComplete: 'off', maxLength: 80, placeholder: 'A friend or relative' })}
          {field('phone', 'Their phone', { keyboardType: 'phone-pad', maxLength: 10 })}
          <Check label="This person may also collect my pet" on={mayCollect} onChange={setMayCollect} />
        </View>
        <View style={styles.group}>
          <SectionHead title="In an emergency" />
          {field('vetName', 'Your vet or clinic', { maxLength: 120 })}
          {field('vetPhone', 'Phone of the vet', { keyboardType: 'phone-pad', maxLength: 10 })}
          {field('limit', 'The partner may spend at the vet without asking (₹)', { keyboardType: 'number-pad', maxLength: 6 })}
          <Words style={text.small}>The partner pays the vet and adds the receipt to your bill. For more than this, you are asked first.</Words>
          <Check label="My pet may be treated in an emergency" on={isAgreed} onChange={setAgreed} />
          {errors.isAgreed ? <Words style={text.error}>{errors.isAgreed}</Words> : null}
        </View>
        <PayWith error={packsError} onPick={setWay} onRetry={reloadPacks} packs={packs} pricePaise={quote.totalPaise} value={pack?.id ?? ONLINE} />
        <View style={box.card}>
          <Line name={pack ? '1 day of your pack' : `${nightWords(quote.nights, space.kind)} at ${rupees(space.pricePaise)}`} value={rupees(totalPaise)} />
          {quote.firstPaise < quote.totalPaise && <Line name="To pay first, for 7 nights" value={rupees(quote.firstPaise)} />}
          {pack && <Line name="Free in the pack after this" value={unitWords(freeOf(pack) - 1, pack.kind)} />}
          <Line name="Total" strong value={rupees(totalPaise)} />
          <Words style={text.small}>
            {pack ? 'The space is yours once they accept. The day is taken from the pack only when your pet arrives, so cancelling before costs nothing.' : `You pay online after they accept, and the space is yours once it is paid. ${stayCancelWords(quote.freeCancelDays, rupees(space.pricePaise), space.kind)}`}
            {space.lateFeePaise > 0 ? ` A pickup long after ${space.closesAt} costs ${rupees(space.lateFeePaise)}.` : ''}
          </Words>
        </View>
      </Body>
      <Footer problem={errors.all ?? ''}>
        <Btn busy={busy} disabled={isBlocked || isAskingPacks} label={`Ask for ${nightWords(quote.nights, space.kind)} · ${pack ? 'with your pack' : rupees(totalPaise)}`} onPress={() => void ask()} />
      </Footer>
    </>
  )
}

const isHere = (status: StayDto['status']) => ['checked_in', 'in_care', 'emergency', 'ready_for_pickup'].includes(status)

/** One stay: the answer, the codes, the daily updates, and home again. */
export function Stay({ id, user, onBack, onChanged, onAgain }: { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onAgain: (kind: StayKind) => void }) {
  const path = `/pet-care/stays/${id}`
  const load = useCallback(() => api(path, staySchema), [path])
  const { data: stay, error, reload } = useLoad(load, 15_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'review' | 'problem' | 'contact'>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  const act = async (name: string, at: string, body: object = {}) => {
    setBusy(name)
    setProblem('')
    try {
      await api(`${path}/${at}`, staySchema, { body, method: 'POST' })
      await refresh()
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy('')
  }
  if (!stay) return <><Header onBack={onBack} title="Your booking" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, provider, pet, space } = stay
  const { label, tone } = stayWords[status]
  const step = stayStep(status)
  const code = stay.startCode ?? stay.returnCode
  const asked = isHere(status) ? stay.lines.filter((line) => line.status === 'proposed') : []
  const money = { ...stay, paidCashPaise: 0, paidOnlinePaise: stay.paidPaise }
  return (
    <>
      <Header onBack={onBack} title={`${workNames[stay.kind]} for ${pet.name}`} />
      <Body>
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{showDays(stay)}</Words>
            <StatusPill label={label} tone={tone} />
          </View>
          <Words>{space.name} · {nightWords(stay.nights, stay.kind)}{stay.isTrial ? ', a trial' : ''}</Words>
          {stay.replyBy && <Words>{provider.name} answers before {inWords(stay.replyBy)}. If not, it ends by itself and costs nothing.</Words>}
          {stay.payBy && <Words>Pay before {inWords(stay.payBy)}. After that the space is free for others.</Words>}
          {stay.cancelReason !== '' && <Words>{stay.cancelReason}</Words>}
          {step >= 0 ? <Timeline names={staySteps} step={step} /> : <Btn label="Look for another place" onPress={() => onAgain(stay.kind)} />}
        </View>
        {stay.isTrial && stay.trial && (
          <View style={box.card}>
            <Words style={text.strong}>{stay.trial.result === 'passed' ? `The trial went well: ${pet.name} joins ${energyWords[stay.trial.energy]}` : 'This daycare is not right for your pet'}</Words>
            <Words>{stay.trial.note}</Words>
            {stay.trial.result === 'passed' && status === 'completed' && <Btn label="Book another day" onPress={() => onAgain(stay.kind)} />}
          </View>
        )}
        {status === 'emergency' && (
          <View style={styles.danger}>
            <Words style={text.strong}>There is an emergency</Words>
            <Words>{provider.name} takes care of {pet.name} and will call you. Please call them now if you can.</Words>
            <Btn icon={icons.phone} label={`Call ${provider.name}`} onPress={() => open(`tel:+91${provider.phone}`)} tone="danger" />
          </View>
        )}
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {code && (
          <View style={styles.code}>
            <Words>{stay.startCode ? `Read this to the partner when you bring ${pet.name}` : `Read this to the partner when you have ${pet.name} back`}</Words>
            <Words style={styles.digits}>{code}</Words>
            <Words style={text.small}>{stay.startCode ? `Bring the vaccination paper too. They are open from ${space.opensAt} to ${space.closesAt}.` : 'Someone else collects? Give the code only to a person on your list.'}</Words>
          </View>
        )}
        {status === 'ready_for_pickup' && stay.returnedAt && (
          <View style={[box.card, { borderColor: k.accent }]}>
            <Words style={text.strong}>Is {pet.name} back with you?</Words>
            <Words>Handed to {stay.returnedTo}, {showTime(stay.returnedAt)}. Without an answer the stay ends by itself after a day.</Words>
            <Btn busy={busy === 'back'} label="Yes, all is well" onPress={() => void act('back', 'confirm-return')} />
          </View>
        )}
        {asked.map((line) => (
          <View key={line.id} style={[box.card, { borderColor: k.accent }]}>
            <Words style={text.strong}>{line.kind === 'vet' ? 'Do you agree to this vet bill?' : 'Do you agree to an extra charge?'}</Words>
            <Line name={line.name} strong value={rupees(line.amountPaise)} />
            {line.kind === 'vet' && <Words>With it, the vet costs more than the {rupees(stay.emergency.limitPaise)} you allowed without asking.</Words>}
            <Photos photos={line.receipt ? [line.receipt] : []} />
            <View style={box.row}>
              <View style={box.fill}><Btn disabled={busy !== ''} label="No" onPress={() => void act('no', `extras/${line.id}`, { approve: false })} tone="plain" /></View>
              <View style={box.fill}><Btn busy={busy === line.id} label="Yes" onPress={() => void act(line.id, `extras/${line.id}`, { approve: true })} /></View>
            </View>
          </View>
        ))}

        {isHere(status) && stay.kind === 'boarding' && stay.updates.length === 0 && <Words>The first update comes tomorrow at the latest.</Words>}
        {stay.updates.length > 0 && <SectionHead title="How it is going" />}
        {stay.updates.map((update) => (
          <View key={update.id} style={box.card}>
            <View style={box.between}><Words style={[text.strong, box.fill]}>{showTime(update.createdAt)}</Words><Words>{appetiteWords[update.ate]}</Words></View>
            <Words>{update.note}</Words>
            <Photos photos={update.photos} />
          </View>
        ))}
        {stay.report !== '' && <View style={box.card}><Words style={text.strong}>How the stay was</Words><Words>{stay.report}</Words><Photos photos={stay.returnPhotos} /></View>}
        {stay.handoverNote !== '' && <View style={box.card}><Words style={text.strong}>What came with {pet.name}</Words><Words>{stay.handoverNote}</Words><Photos photos={stay.handoverPhotos} /></View>}

        <View style={box.card}>
          <Words style={text.strong}>{provider.name}</Words>
          <Words>{[provider.addressLine, provider.area, provider.city].filter(Boolean).join(', ')}</Words>
          <View style={box.row}>
            <View style={box.fill}><Btn icon={icons.phone} label="Call" onPress={() => open(`tel:+91${provider.phone}`)} tone="plain" /></View>
            <View style={box.fill}><Btn icon={icons.pin} label="Way" onPress={() => open(`https://www.google.com/maps/dir/?api=1&destination=${provider.location.latitude},${provider.location.longitude}`)} tone="plain" /></View>
          </View>
        </View>

        <View style={box.card}>
          {stay.lines.filter((line) => line.status === 'approved').map((line) => <Line key={line.id} name={line.name} value={rupees(line.amountPaise)} />)}
          {stay.pack && <Words>Paid with a day of your pack "{stay.pack.name}".{stay.canCancel ? ' If you cancel before your pet arrives, the day stays in the pack.' : ''}</Words>}
          <MoneyLines money={{ ...money, duePaise: stay.canPayOnline ? stay.duePaise : 0 }} />
          {stay.isPaymentLate && <Words style={text.error}>This week is not paid yet. {pet.name} stays in good care, and our team will call you.</Words>}
          {stay.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(stay.duePaise)}`} onPress={() => setSheet('pay')} />}
          {stay.canPayOnline && status === 'accepted' && stay.duePaise < stay.totalPaise && <Words style={text.small}>This is for the first 7 nights. The next week is asked for when it starts.</Words>}
        </View>

        {step >= 0 && status !== 'completed' && !stay.returnedAt && (
          <View style={box.card}>
            <Words style={text.strong}>Who may be called or collect {pet.name}</Words>
            {stay.contacts.map((one) => (
              <View key={one.id} style={box.between}>
                <View style={box.fill}><Words style={text.strong}>{one.name}</Words><Words>{one.phone} · {[one.isBackup && 'we call', one.mayCollect && 'may collect'].filter(Boolean).join(', ') || 'no role'}</Words></View>
                {stay.contacts.some((other) => other !== one && other.isBackup) && (
                  <TextLink label="Remove" onPress={() => void saveContacts(path, stay.contacts.filter((other) => other !== one)).then(refresh, (e: unknown) => setProblem(whyOf(e)))} tint={k.danger} />
                )}
              </View>
            ))}
            {stay.contacts.length < 5 && <TextLink label="Add a person" onPress={() => setSheet('contact')} />}
          </View>
        )}
        {status === 'completed' && (stay.review ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={stay.review.rating} />{stay.review.comment !== '' && <Words>{stay.review.comment}</Words>}</View> : <Btn icon={icons.star} label="Rate this stay" onPress={() => setSheet('review')} />)}
        {stay.canCancel && <CancelNote paidPaise={stay.paidPaise} refundPaise={stay.cancelRefundPaise} />}
        {stay.canCancel && <Btn label="Cancel this stay" onPress={() => setSheet('cancel')} tone="danger" />}
        {status !== 'requested' && status !== 'declined' && <View style={styles.center}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={stay.duePaise} isOnlineOnly onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel stay" onCancel={async (reason) => {
          await api(`${path}/cancel`, staySchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
      {sheet === 'contact' && <ContactSheet onClose={close} onSave={(person) => saveContacts(path, [...stay.contacts, person]).then(refresh)} />}
      {sheet === 'review' && <ReviewSheet name={provider.name} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
    </>
  )
}

type Person = Omit<StayDto['contacts'][number], 'id'>
const saveContacts = (path: string, people: readonly Person[]) =>
  api(`${path}/contacts`, staySchema, { body: people.map(({ name, phone, isBackup, mayCollect }) => ({ isBackup, mayCollect, name, phone })), method: 'PUT' })

function ContactSheet({ onClose, onSave }: { onClose: () => void; onSave: (person: Person) => Promise<unknown> }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [isBackup, setBackup] = useState(false)
  const [mayCollect, setCollect] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      await onSave({ isBackup, mayCollect, name, phone })
      onClose()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={name.trim().length < 2 || phone.length !== 10} label="Save" onPress={() => void save()} />} onClose={onClose} title="Add a person">
      <Field label="Name" maxLength={80} onChangeText={setName} value={name} />
      <Field keyboardType="phone-pad" label="Phone" maxLength={10} onChangeText={setPhone} value={phone} />
      <Check label="May collect my pet" on={mayCollect} onChange={setCollect} />
      <Check label="May be called when I do not answer" on={isBackup} onChange={setBackup} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

export function StayRow({ stay, onPress }: { stay: StayDto; onPress: () => void }) {
  const { label, tone } = stayWords[stay.status]
  const title = `${workNames[stay.kind]} for ${stay.pet.name}`
  const asks = isHere(stay.status) && stay.lines.some(({ status }) => status === 'proposed')
  const todo =
    stay.status === 'emergency' ? 'Emergency: call the partner'
    : asks ? 'Your answer is needed about a bill'
    : stay.status === 'accepted' && stay.payBy ? `Pay ${rupees(stay.duePaise)} before ${inWords(stay.payBy)}`
    : stay.canPayOnline ? `${rupees(stay.duePaise)} to pay`
    : stay.status === 'ready_for_pickup' && stay.returnedAt ? 'Is your pet back with you?' : ''
  return (
    <Press accessibilityLabel={`${title}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{title}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{stay.provider.name} · {showDay(stay.firstDay)}, {nightWords(stay.nights, stay.kind)}</Words>
      {todo !== '' && <Words style={styles.ask}>{todo}</Words>}
    </Press>
  )
}

const styles = StyleSheet.create({
  ask: { color: k.dark, fontWeight: '700' },
  card: { flexDirection: 'row', gap: 14 },
  center: { alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  code: { alignItems: 'center', backgroundColor: k.tint, borderRadius: 22, gap: 6, padding: 16 },
  danger: { backgroundColor: k.dangerTint, borderRadius: 22, gap: 10, padding: 14 },
  digits: { color: k.dark, fontSize: 34, fontWeight: '800', letterSpacing: 8, lineHeight: 42 },
  group: { gap: 12 },
  photo: { borderRadius: 18, height: 110, width: 92 },
  warn: { backgroundColor: k.tint, borderRadius: 18, gap: 4, padding: 14 },
  words: { flex: 1, gap: 3 },
})
