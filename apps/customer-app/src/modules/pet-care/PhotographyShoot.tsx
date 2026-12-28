import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { slotsSchema } from '@shared/contracts/pet-care'
import { DELETE_WARN_DAYS, NO_PHOTOS_BACK_BPS, shootSchema, weatherNames, weathers } from '@shared/contracts/pet-care/photography'
import type { ShootDto, Weather } from '@shared/contracts/pet-care/photography'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { addDays, dayName, showClock, showDay, showTime, today } from './model'
import { Body, Btn, CancelSheet, Check, Chip, Failed, Header, Line, Loading, Photo, Pick, SectionHead, Sheet, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { PackageLines, count, shootStep, shootSteps, stageWords } from './PhotographyParts'
import { DayChips } from './Provider'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet } from './sheets'
import { whyOf } from './why'

const open = (url: string) => void Linking.openURL(url).catch(() => undefined)
const reasons = ['My plans changed', 'My pet is not well', 'I found another photographer', 'I asked by mistake', 'Another reason'] as const

/** One session, from the request to the day the photos are deleted. */
export function Shoot({ id, user, onBack, onChanged, onAgain, onChoose, onPhotos }: {
  id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onAgain: (providerId: string) => void; onChoose: () => void; onPhotos: () => void
}) {
  const path = `/pet-care/shoots/${id}`
  const load = useCallback(() => api(path, shootSchema), [path])
  const { data: shoot, error, reload } = useLoad(load, 12_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'review' | 'problem' | 'date'>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  const act = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name)
    setProblem('')
    try {
      await action()
      await refresh()
    } catch (e) {
      setProblem(whyOf(e))
      void reload()
    }
    setBusy('')
  }
  if (!shoot) return <><Header onBack={onBack} title="Photo session" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { stage, provider, pet, offer } = shoot
  const step = shootStep(stage)
  const isBefore = ['asked', 'to_pay', 'booked'].includes(stage)
  const answer = (agree: boolean) => act(agree ? 'yes' : 'no', () => api(`${path}/offer`, shootSchema, { body: { agree, way: offer?.way }, method: 'POST' }))
  return (
    <>
      <Header onBack={onBack} title="Photo session" />
      <Body>
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{showTime(shoot.startsAt)}</Words>
            <StatusPill {...stageWords(shoot)} />
          </View>
          <Words>{shoot.package.name} for {pet.name}{shoot.isRepeat ? ', the free second try' : ''}</Words>
          <StageWords shoot={shoot} />
          {shoot.cancelReason !== '' && <Words>{shoot.cancelReason}</Words>}
          {step >= 0 && <Timeline names={shootSteps} step={step} />}
          {stage === 'over' && <Btn label="Ask again" onPress={() => onAgain(provider.id)} />}
        </View>
        {problem !== '' && <Words style={text.error}>{problem}</Words>}

        {offer && (
          <View style={[box.card, { borderColor: k.accent }]}>
            <Words style={text.strong}>{pet.name} does not take part today</Words>
            {offer.way === 'repeat' && offer.startsAt
              ? <Words>The photographer offers one free second try of {offer.minutes} minutes: {showTime(offer.startsAt)}. There is only one.</Words>
              : <Words>The photographer offers to stop here without photos. {rupees(offer.refundPaise)} goes back to your wallet: {NO_PHOTOS_BACK_BPS / 100}% of the price, at most what you paid.</Words>}
            <Words style={text.small}>Please answer before {showTime(offer.answerBy)}.</Words>
            <View style={box.row}>
              <View style={box.fill}><Btn busy={busy === 'no'} disabled={busy !== ''} label="No" onPress={() => void answer(false)} tone="plain" /></View>
              <View style={box.fill}><Btn busy={busy === 'yes'} disabled={busy !== ''} label="Yes" onPress={() => void answer(true)} /></View>
            </View>
          </View>
        )}
        {shoot.startCode && (
          <View style={box.card}>
            <Words style={text.strong}>Your code</Words>
            <Words style={styles.code}>{shoot.startCode}</Words>
            <Words>Read it to the photographer when you meet, not earlier.</Words>
          </View>
        )}
        {stage === 'choosing' && <Btn icon={icons.gallery} label="Choose your photos" onPress={onChoose} />}
        {stage === 'editing' && !shoot.areFilesDeleted && <Btn icon={icons.gallery} label="See the previews" onPress={onChoose} tone="plain" />}
        {stage === 'delivered' && <Delivered onPhotos={onPhotos} shoot={shoot} />}

        <View style={box.card}>
          <View style={box.row}>
            <Photo icon={icons.camera} style={styles.face} uri={provider.image} />
            <View style={box.fill}>
              <Words style={text.strong}>{provider.name}</Words>
              <Words>{[provider.addressLine, provider.area, provider.city].filter(Boolean).join(', ')}</Words>
            </View>
          </View>
          <View style={box.row}>
            <View style={box.fill}><Btn icon={icons.phone} label="Call" onPress={() => open(`tel:+91${provider.phone}`)} tone="plain" /></View>
            {shoot.package.place === 'studio' && isBefore && <View style={box.fill}><Btn icon={icons.pin} label="Way" onPress={() => open(`https://www.google.com/maps/dir/?api=1&destination=${provider.location.latitude},${provider.location.longitude}`)} tone="plain" /></View>}
          </View>
          {shoot.address && <Words>The photographer comes to: {shoot.address.line}, {shoot.address.city}</Words>}
        </View>

        <View style={box.card}>
          <Line name="Package" value={rupees(shoot.package.pricePaise)} />
          {shoot.extraPhotos > 0 && <Line name={count(shoot.extraPhotos, 'extra photo')} value={rupees(shoot.extraPaise)} />}
          {shoot.lateOffPaise > 0 && <Line name={`${count(shoot.lateDays, 'day')} late`} value={`-${rupees(shoot.lateOffPaise)}`} />}
          <MoneyLines money={{ ...shoot, paidCashPaise: 0, paidOnlinePaise: shoot.paidPaise }} />
          {shoot.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(shoot.duePaise)}`} onPress={() => setSheet('pay')} />}
          {(stage === 'to_pay' || stage === 'booked') && <Words style={text.small}>The rest is paid after you chose the photos.</Words>}
        </View>

        {isBefore && (
          <View style={box.card}>
            <Words style={text.strong}>Grooming before the shoot</Words>
            <Words>A bath and a brush one or two days before make better photos. You find groomers on the first page of Pet Care.</Words>
          </View>
        )}
        <View style={box.card}><PackageLines item={shoot.package} /></View>
        <View style={box.card}>
          <Words style={text.strong}>What the photographer knows</Words>
          <Line name="Flash" value={shoot.noFlash ? 'No flash' : 'Allowed'} />
          <Line name="Treats" value={shoot.treatsAllowed ? 'Allowed' : 'Not allowed'} />
          {shoot.scares !== '' && <Words>Frightened by: {shoot.scares}</Words>}
          <Words>{count(shoot.animals, 'animal')}{shoot.people > 0 ? `, ${shoot.people} ${shoot.people === 1 ? 'person' : 'people'}` : ''}</Words>
        </View>
        {shoot.breaks.length > 0 && <Words>Breaks for {pet.name}: {shoot.breaks.map(({ startedAt }) => showClock(startedAt)).join(', ')}</Words>}

        <View style={box.card}>
          <Check
            about={shoot.allowsMarketing ? 'The photographer may show photos of this session to other customers. Switch it off, and they are taken away at once.' : 'Off: photos of this session are not shown to anyone else.'}
            label="The photographer may show the photos as past work"
            on={shoot.allowsMarketing}
            onChange={(isAllowed) => busy === '' && void act('marketing', () => api(`${path}/marketing`, shootSchema, { body: { isAllowed }, method: 'PUT' }))}
          />
          {busy === 'marketing' && <Words>One moment</Words>}
        </View>

        {shoot.changes.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>New dates</Words>
            {shoot.changes.map((one) => <Words key={one.at}>{one.by === 'customer' ? 'You' : provider.name}: {showTime(one.from)} to {showTime(one.to)}, {weatherNames[one.weather].toLowerCase()}</Words>)}
          </View>
        )}
        {shoot.changesLeft > 0 && (
          <>
            <Btn label="New date for bad weather" onPress={() => setSheet('date')} tone="plain" />
            <Words style={text.small}>It is free. {count(shoot.changesLeft, 'change')} left.</Words>
          </>
        )}
        {shoot.canCancel && <CancelNote paidPaise={shoot.paidPaise} refundPaise={shoot.cancelRefundPaise} />}
        {shoot.canCancel && <Btn label="Cancel this session" onPress={() => setSheet('cancel')} tone="danger" />}
        {stage === 'delivered' && (shoot.review
          ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={shoot.review.rating} />{shoot.review.comment !== '' && <Words>{shoot.review.comment}</Words>}</View>
          : <Btn icon={icons.star} label="Rate this session" onPress={() => setSheet('review')} tone="plain" />)}
        {stage !== 'asked' && shoot.status !== 'declined' && <View style={styles.middle}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={shoot.duePaise} isOnlineOnly onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel session" onCancel={async (reason) => {
          await api(`${path}/cancel`, shootSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={reasons} />
      )}
      {sheet === 'review' && <ReviewSheet name={provider.name} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
      {sheet === 'date' && <DateSheet onClose={close} onDone={refresh} path={path} />}
    </>
  )
}

/** What happens now and until when. */
function StageWords({ shoot }: { shoot: ShootDto }) {
  const { stage, provider, status } = shoot
  const late = shoot.lateDays > 0 ? ` They are ${count(shoot.lateDays, 'day')} late. You get ${rupees(shoot.latePaise)} back for each day, up to ${rupees(shoot.maxLatePaise)}.` : ''
  if (stage === 'asked') return <Words>{provider.name} answers before {shoot.replyBy ? showTime(shoot.replyBy) : 'the start'}. If not, the request ends by itself and costs nothing.</Words>
  if (stage === 'to_pay') return <Words>Pay the advance of {rupees(shoot.advancePaise)}{shoot.payBy ? ` before ${showTime(shoot.payBy)}` : ''}. Without it the session is cancelled.</Words>
  if (stage === 'booked') return <Words>Everything is ready for the session.</Words>
  if (stage === 'shooting') return <Words>The session started. Give your pet time.</Words>
  if (stage === 'previews') return <Words>The pictures are taken. The previews come until {shoot.deliverBy ? showDay(shoot.deliverBy) : 'soon'}.{late}</Words>
  if (stage === 'choosing') return <Words>The previews are ready. The edited photos come at most {count(shoot.package.deliveryDays, 'day')} after your choice, so the date moves when you choose later.</Words>
  if (stage === 'editing') return <Words>The edited photos come until {shoot.deliverBy ? showDay(shoot.deliverBy) : 'soon'}.{late}</Words>
  if (status === 'no_show') return <Words>You were not there. The advance is kept.</Words>
  return null
}

function Delivered({ shoot, onPhotos }: { shoot: ShootDto; onPhotos: () => void }) {
  if (shoot.areFilesDeleted) return <View style={box.card}><Words>The time to open these photos is over. They were deleted.</Words></View>
  const isSoon = shoot.keepUntil !== null && shoot.keepUntil <= addDays(today(), DELETE_WARN_DAYS)
  return (
    <View style={box.card}>
      <Words style={text.strong}>Your {count(shoot.photos.filter(({ hasFinal }) => hasFinal).length, 'photo')}</Words>
      {shoot.canDownload ? <Btn icon={icons.gallery} label="Open the photos" onPress={onPhotos} /> : <Words>They open when everything is paid.</Words>}
      {shoot.keepUntil && <Words style={isSoon ? text.error : text.small}>You can open them until {showDay(shoot.keepUntil)}. Then they are deleted.</Words>}
    </View>
  )
}

/** A new date for bad weather, from the free times of the photographer. */
function DateSheet({ path, onClose, onDone }: { path: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [weather, setWeather] = useState<Weather>()
  const [day, setDay] = useState(addDays(today(), 1))
  const [startsAt, setStartsAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const load = useCallback(() => api(`${path}/slots?day=${day}`, slotsSchema), [day, path])
  const slots = useLoad(load)
  const free = slots.isLoading ? undefined : slots.data
  const time = free?.includes(startsAt) ? startsAt : ''
  const save = async () => {
    setBusy(true)
    setProblem('')
    try {
      await api(`${path}/date`, shootSchema, { body: { startsAt: time, weather }, method: 'POST' })
      await onDone()
      onClose()
    } catch (e) {
      setProblem(whyOf(e))
      void slots.reload()
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!time || !weather} label={time ? `Move to ${dayName(day)}, ${showClock(time)}` : 'Choose a time'} onPress={() => void save()} />} onClose={onClose} title="Choose a new date">
      <Pick label="Why" onPick={setWeather} options={weathers.map((one) => [one, weatherNames[one]] as const)} value={weather} />
      <SectionHead title="When" />
      <DayChips day={day} days={14} onDay={setDay} />
      {!free ? (slots.error ? <Failed error={slots.error} onRetry={() => void slots.reload()} /> : <Loading />) : (
        <View style={styles.times}>
          {free.length === 0 && <Words>No free time on this day. Try the next one.</Words>}
          {free.map((at) => <Chip key={at} label={showClock(at)} on={at === time} onPress={() => setStartsAt(at)} />)}
        </View>
      )}
      <Words style={text.small}>The photographer sees the new date at once. Nobody has to accept it.</Words>
      {problem !== '' && <Words style={text.error}>{problem}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  code: { color: k.text, fontSize: 30, fontWeight: '800', letterSpacing: 6, lineHeight: 38 },
  face: { borderRadius: 14, height: 52, width: 52 },
  middle: { alignItems: 'center' },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
