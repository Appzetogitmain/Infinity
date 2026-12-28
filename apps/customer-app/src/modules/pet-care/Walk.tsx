import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { MAX_WALK_PETS, liveWalkSchema, walkPriceSchema, walkSchema } from '@shared/contracts/pet-care'
import type { PetDto, WalkDto, WalkMinutes } from '@shared/contracts/pet-care'
import { ApiRequestError } from '@shared/contracts/http'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import type { SavedAddress } from '../../kit/addressBook'
import { newId, rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Cover } from './Cover'
import { DayChips } from './Provider'
import { WalkMap } from './WalkMap'
import { cancelWords, dayName, halfHours, showClock, showTime, today, walkEventWords, walkStep, walkSteps, walkTotal, walkWords } from './model'
import { Body, Btn, CancelSheet, Check, Chip, Failed, Field, Footer, Header, Line, Loading, Notice, Option, Photo, Photos, SectionHead, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet, cancelReasons } from './sheets'
import { whyOf } from './why'

const pricesSchema = z.array(walkPriceSchema)
const fetchPrices = () => api('/pet-care/walks/prices', pricesSchema)
/** A walker needs time to come. The server wants 15 minutes; these are for reading the page. */
const LEAD = 20 * 60_000

/** Asks for a walk. Walkers nearby see it, and the first one who accepts comes. */
export function RequestWalk({ dogs, address, onAddDog, onAddress, onBack, onDone }: { dogs: PetDto[]; onAddDog: () => void; address: SavedAddress | undefined; onAddress: () => void; onBack: () => void; onDone: (id: string) => Promise<void> }) {
  const { data: prices, error, reload } = useLoad(fetchPrices)
  const [chosen, setChosen] = useState<string[]>()
  // A dog that was added from here is taken at once.
  const petIds = chosen ?? (dogs[0] ? [dogs[0].id] : [])
  const [length, setLength] = useState<WalkMinutes>()
  const [day, setDay] = useState(today())
  const [picked, setPicked] = useState('')
  const [handlingNote, setNote] = useState('')
  const [allowsGroup, setGroup] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(newId)
  const [opened] = useState(() => Date.now())
  const times = halfHours(day, new Date(opened + LEAD))
  const time = times.includes(picked) ? picked : ''
  const price = prices?.find(({ minutes }) => minutes === length) ?? prices?.[0]
  const totalPaise = price ? walkTotal(price, petIds.length) : 0

  const ask = async () => {
    if (!price) return
    if (!dogs.length) return onAddDog()
    if (!petIds.length) return setProblem('Choose a dog.')
    if (!time) return setProblem('Choose a time.')
    if (!address) return setProblem('Choose where the walker should come to.')
    setBusy(true)
    setProblem('')
    try {
      const { city, label, landmark, line, location, pincode } = address
      const walk = await api('/pet-care/walks', walkSchema, {
        body: { address: { city, label, landmark, line, location, pincode }, allowsGroup, expectedTotalPaise: totalPaise, handlingNote, minutes: price.minutes, petIds, startsAt: time },
        headers: { 'Idempotency-Key': key },
        method: 'POST',
      })
      await onDone(walk.id)
    } catch (e) {
      setProblem(whyOf(e))
      if (e instanceof ApiRequestError) {
        setKey(newId())
        if (e.code === 'PRICE_CHANGED') void reload()
      }
      setBusy(false)
    }
  }
  if (!prices) return <><Header onBack={onBack} title="Dog walking" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  if (!price) {
    return (
      <>
        <Header onBack={onBack} title="Dog walking" />
        <Notice body="We are still looking for walkers in your city." title="Walks open here soon" />
      </>
    )
  }
  return (
    <>
      <Header onBack={onBack} title="Dog walking" />
      <Body hasFooter>
        <Cover about="A walker comes to your door, and you follow them on the map" picture="walking" title="Happy paws, every day" />
        {dogs.length > 1 && (
          <View>
            <SectionHead title="Who goes for a walk?" />
            {dogs.map((dog) => (
              <Option
                key={dog.id}
                label={dog.name}
                on={petIds.includes(dog.id)}
                onPress={() => setChosen(petIds.includes(dog.id) ? petIds.filter((id) => id !== dog.id) : petIds.length < MAX_WALK_PETS ? [...petIds, dog.id] : petIds)}
                role="checkbox"
              />
            ))}
          </View>
        )}
        <View>
          <SectionHead title="How long?" />
          {prices.map((one) => <Option key={one.minutes} label={`${one.minutes} minutes`} on={one.minutes === price.minutes} onPress={() => setLength(one.minutes)} price={rupees(walkTotal(one, Math.max(1, petIds.length)))} role="radio" />)}
        </View>
        <View>
          <SectionHead title="When?" />
          <DayChips day={day} days={7} onDay={setDay} />
          <View style={styles.times}>
            {times.length === 0 && <Words>No more walks today. Try tomorrow.</Words>}
            {times.map((at) => <Chip key={at} label={showClock(at)} on={at === time} onPress={() => setPicked(at)} />)}
          </View>
        </View>
        <View style={[box.card, box.row]}>
          <View style={box.fill}>
            <Words style={text.strong}>{address ? address.label || 'Address' : 'No address yet'}</Words>
            {address && <Words>{[address.line, address.city].filter(Boolean).join(', ')}</Words>}
          </View>
          <TextLink label={address ? 'Change' : 'Add'} onPress={onAddress} />
        </View>
        <Field label="What should the walker know? (optional)" maxLength={500} multiline onChangeText={setNote} placeholder="Afraid of scooters. Please stay out of the main road." value={handlingNote} />
        <Check about="Only with dogs whose owners said yes too, and at most three together." label="My dog may walk with dogs of other homes" on={allowsGroup} onChange={setGroup} />
        <Words style={text.small}>You pay after a walker accepts, online or in cash. {cancelWords(price.freeCancelHours, price.visitFeePaise > 0 ? rupees(price.visitFeePaise) : '')}</Words>
      </Body>
      <Footer problem={problem}>
        <Btn busy={busy} label={!dogs.length ? `Add your dog · ${rupees(walkTotal(price, 1))}` : time ? `Ask for ${dayName(day)}, ${showClock(time)} · ${rupees(totalPaise)}` : 'Choose a time'} onPress={() => void ask()} />
      </Footer>
    </>
  )
}

const isLive = (status: WalkDto['status']) => status === 'in_progress' || status === 'incident'

/** One walk: the search, the codes, the map while it goes on, and the summary. */
export function Walk({ id, user, onBack, onChanged, onAgain }: { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onAgain: () => void }) {
  const path = `/pet-care/walks/${id}`
  const load = useCallback(() => api(path, walkSchema), [path])
  const { data: walk, error, reload } = useLoad(load, 8_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'review' | 'problem'>()
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  if (!walk) return <><Header onBack={onBack} title="Walk" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, walker, summary } = walk
  const { label, tone } = walkWords[status]
  const step = walkStep(status)
  const names = walk.pets.map(({ name }) => name).join(' and ')
  const code = walk.startCode ?? walk.returnCode
  return (
    <>
      <Header onBack={onBack} title={`Walk for ${names}`} />
      <Body>
        {isLive(status) && <Live path={path} walk={walk} />}
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{showTime(walk.startsAt)}, {walk.minutes} minutes</Words>
            <StatusPill label={label} tone={tone} />
          </View>
          {status === 'requested' && walk.searchUntil && <Words>We ask walkers near you until {showClock(walk.searchUntil)}. If nobody is free, it ends by itself and costs nothing.</Words>}
          {walk.cancelReason !== '' && <Words>{walk.cancelReason}</Words>}
          {step >= 0 ? <Timeline names={walkSteps} step={step} /> : <Btn label="Ask for another time" onPress={onAgain} />}
        </View>
        {code && (
          <View style={styles.code}>
            <Words>{walk.startCode ? `Read this to the walker when they take ${names}` : `Read this to the walker when you have ${names} back`}</Words>
            <Words style={styles.digits}>{code}</Words>
            <Words style={text.small}>Tell it only when you stand in front of each other.</Words>
          </View>
        )}
        {walker && (
          <View style={box.card}>
            <View style={box.row}>
              <Photo icon={icons.person} style={{ borderRadius: 26, height: 52, width: 52 }} uri={walker.image} />
              <View style={box.fill}>
                <Words style={text.strong}>{walker.name}</Words>
                {walker.ratingCount > 0 ? <Words>{walker.rating} stars from {walker.ratingCount} walks</Words> : <Words>New walker, checked by our team</Words>}
              </View>
            </View>
            <Btn icon={icons.phone} label="Call the walker" onPress={() => void Linking.openURL(`tel:+91${walker.phone}`).catch(() => undefined)} tone="plain" />
          </View>
        )}
        {summary && (
          <View style={box.card}>
            <Line name="Distance" value={`${(summary.meters / 1000).toFixed(1)} km`} />
            <Line name="Time" value={`${summary.minutes} min`} />
            {summary.events.map((event) => <Line key={event.at} name={`${walkEventWords[event.kind]}${event.note && `: ${event.note}`}`} value={showClock(event.at)} />)}
            {summary.note !== '' && <Words>{summary.note}</Words>}
          </View>
        )}
        <Photos photos={[walk.startPhoto, walk.returnPhoto].filter(Boolean)} />
        <View style={box.card}>
          <MoneyLines money={walk} />
          {walk.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(walk.duePaise)}`} onPress={() => setSheet('pay')} />}
          {walk.canPayOnline && <Words style={text.small}>Or pay the walker in cash.</Words>}
        </View>
        {status === 'returned' && (walk.review ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={walk.review.rating} />{walk.review.comment !== '' && <Words>{walk.review.comment}</Words>}</View> : <Btn icon={icons.star} label="Rate this walk" onPress={() => setSheet('review')} />)}
        {status === 'returned' && <Btn label="Book another walk" onPress={onAgain} tone="plain" />}
        {walk.canCancel && <CancelNote paidPaise={walk.paidOnlinePaise + walk.paidCashPaise} refundPaise={walk.cancelRefundPaise} />}
        {walk.canCancel && <Btn label="Cancel this walk" onPress={() => setSheet('cancel')} tone="danger" />}
        {walker && <View style={{ alignItems: 'center' }}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={walk.duePaise} onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel walk" onCancel={async (reason) => {
          await api(`${path}/cancel`, walkSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
      {sheet === 'review' && <ReviewSheet name={walker?.name ?? 'the walk'} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
    </>
  )
}

/** The map. It is asked for only while the walk goes on, and the server answers only then. */
function Live({ path, walk }: { path: string; walk: WalkDto }) {
  const load = useCallback(() => api(`${path}/live`, liveWalkSchema), [path])
  const { data: live, error } = useLoad(load, 5_000)
  return (
    <>
      <WalkMap dog={live?.location ?? null} home={walk.address.location} route={live?.route ?? []} />
      {error && !live ? <Words style={text.error}>{error}</Words> : null}
      {live?.isLost ? (
        <View style={styles.lost}>
          <Words style={text.strong}>We lost the walker's phone</Words>
          <Words>{live.locatedAt ? `The last place is from ${showClock(live.locatedAt)}.` : 'No place has come in yet.'} The battery or the network may be gone. Call the walker, or report a problem below.</Words>
        </View>
      ) : (
        live && !live.location && <Words>The map moves as soon as the walker's phone sends its place.</Words>
      )}
      {live?.events.map((event) => <Line key={event.at} name={`${walkEventWords[event.kind]}${event.note && `: ${event.note}`}`} value={showClock(event.at)} />)}
    </>
  )
}

const styles = StyleSheet.create({
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  code: { alignItems: 'center', backgroundColor: k.tint, borderRadius: 22, gap: 6, padding: 16 },
  digits: { color: k.dark, fontSize: 34, fontWeight: '800', letterSpacing: 8, lineHeight: 42 },
  lost: { backgroundColor: k.dangerTint, borderRadius: 18, gap: 4, padding: 14 },
})
