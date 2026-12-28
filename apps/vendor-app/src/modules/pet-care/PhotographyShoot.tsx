import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { slotsSchema } from '@shared/contracts/pet-care'
import { NO_PHOTOS_BACK_BPS, repeatMinutesOf, shootPlaceNames, shootSchema, shootStyleNames, weatherNames, weathers } from '@shared/contracts/pet-care/photography'
import type { ShootDto, ShootPhoto, Weather } from '@shared/contracts/pet-care/photography'
import { CameraOff, ImagePlus, Send, TriangleAlert } from 'lucide-react-native'
import { api } from '../../api'
import { colors } from '../../theme'
import { Box, Button, Choices, Failed, Fill, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { addDays, rupees, showClock, showDay, showTime, timeLeft, today } from './model'
import { Check, Customer, Line, PetLine, ProblemSheet, WordsSheet } from './parts'
import { PrivatePhoto, count, stageOf } from './PhotographyParts'
import { canPickFile, pickFile, sendFile } from './upload'
import { whyOf } from './why'

/** The server keeps these two kinds as private photos. */
const FILES = 'image/jpeg,image/png'
type Open = 'decline' | 'cancel' | 'start' | 'noShow' | 'date' | 'offer' | 'finish' | 'previews' | 'deliver' | 'problem' | { photo: ShootPhoto }

/** One session, with only the steps that can be taken now. */
export function ShootPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/photography/shoots/${id}`
  const load = useCallback(() => api(at, shootSchema), [at])
  const { data: shoot, error, reload } = useLoad(load, 12_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const refresh = () => Promise.all([reload(), onChanged()])
  const act = async (step: string, body: object = {}, method: 'POST' | 'DELETE' = 'POST') => {
    await api(`${at}/${step}`, shootSchema, { method, ...(method === 'POST' ? { body } : {}) })
    await refresh()
  }
  const tap = (step: string, method?: 'DELETE') => void run(() => act(step, {}, method).catch((e: unknown) => say(whyOf(e))))
  const upload = (step: string) =>
    pickFile(FILES, (file) => void run(async () => {
      try {
        await sendFile(`${at}/${step}`, shootSchema, file)
        await refresh()
      } catch (e) {
        say(whyOf(e))
      }
    }), { onError: say })

  if (!shoot) return <Page onBack={onBack} title="Photo session">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { stage, pet, package: item } = shoot
  const isBefore = stage === 'to_pay' || stage === 'booked'
  const isResting = shoot.breaks.some(({ endedAt }) => !endedAt)
  const isOverdue = new Date(shoot.startsAt).getTime() <= now
  const [label, tone] = stageOf(shoot)
  const send = (step: string) => (body: object) => act(step, body)
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'decline' ? <WordsSheet about="The owner reads this, and can look for someone else." button="Decline" danger label="Why can you not take it?" onClose={close} onSend={(reason) => act('decline', { reason })} title="Decline this session?" />
        : open === 'cancel' ? <WordsSheet about="The owner reads this and gets everything back." button="Cancel the session" danger label="Why?" onClose={close} onSend={(reason) => act('cancel', { reason })} title="Cancel this session?" />
        : open === 'start' ? <StartSheet onClose={close} onSend={send('start')} pet={pet.name} />
        : open === 'noShow' ? <SureSheet about={`Call the owner first. The advance of ${rupees(shoot.advancePaise)} is kept, and the session ends.`} button="The owner did not come" onClose={close} onSend={send('no-show')} title="Nobody came?" />
        : open === 'finish' ? <SureSheet about="After this you add the previews. You cannot go back." button="The pictures are taken" onClose={close} onSend={send('finish')} title="Finish the session?" />
        : open === 'previews' ? <SureSheet about={`The owner chooses ${count(item.photos, 'photo')} or more. You cannot change the previews after this.`} button={`Send ${count(shoot.photos.length, 'preview')}`} onClose={close} onSend={send('previews')} title="Send the previews?" />
        : open === 'deliver' ? <SureSheet about="The owner can open the edited photos once everything is paid. You cannot change them after this." button="Deliver the photos" onClose={close} onSend={send('deliver')} title="Deliver the photos?" />
        : open === 'date' ? <DateSheet at={at} onClose={close} onSend={send('date')} />
        : open === 'offer' ? <OfferSheet at={at} onClose={close} onSend={send('offer')} shoot={shoot} />
        : open === 'problem' ? <ProblemSheet onClose={close} onSent={close} orderId={id} path={path} />
        : open ? <PhotoSheet at={at} onClose={close} onSend={send(`photos/${open.photo.id}/portfolio`)} photo={open.photo} shoot={shoot} />
        : undefined
      }
      title={`Photos of ${pet.name}`}
    >
      {shoot.noFlash && !['delivered', 'over'].includes(stage) && (
        <Box alert>
          <Row><CameraOff color={colors.danger} size={22} /><Fill><Strong>No flash</Strong><Text>Bright light frightens {pet.name}.</Text></Fill></Row>
        </Box>
      )}
      <Box alert={stage === 'asked' || tone === 'danger'}>
        <Row>
          <Fill><Strong>{showTime(shoot.startsAt)} to {showClock(shoot.endsAt)}</Strong></Fill>
          <Tag label={label} tone={tone} />
        </Row>
        <Text tone="muted">{item.name}, {shootPlaceNames[item.place].toLowerCase()}{shoot.isRepeat ? ', the free second try' : ''}</Text>
        {shoot.cancelReason !== '' && <Text tone="muted">{shoot.cancelReason}</Text>}
        {stage === 'asked' && (
          <>
            {shoot.replyBy && <Text tone="danger">{timeLeft(shoot.replyBy, now)} to answer. After that it is declined by itself.</Text>}
            <Button busy={busy} label="Accept" onPress={() => tap('confirm')} />
            <Button label="Decline" onPress={() => setOpen('decline')} tone="danger" />
          </>
        )}
        {stage === 'to_pay' && <Text>The owner has until {shoot.payBy ? showTime(shoot.payBy) : 'the start'} to pay the advance. The time is kept.</Text>}
        {stage === 'booked' && today(new Date(shoot.startsAt)) <= today() && <Button label={`${pet.name} is here`} onPress={() => setOpen('start')} />}
        {stage === 'booked' && isOverdue && <Button label="The owner did not come" onPress={() => setOpen('noShow')} tone="soft" />}
        {stage === 'shooting' && (
          <>
            {isResting ? <Button busy={busy} label="Go on after the break" onPress={() => tap('go-on')} /> : <Button busy={busy} label="Start a break" onPress={() => tap('break')} tone="soft" />}
            <Button label="The pictures are taken" onPress={() => setOpen('finish')} tone={isResting ? 'soft' : 'primary'} />
            {shoot.offer
              ? <Text>You offered {shoot.offer.way === 'repeat' && shoot.offer.startsAt ? `a second try, ${showTime(shoot.offer.startsAt)}` : `${rupees(shoot.offer.refundPaise)} back`}. Ask the owner to answer in the app.</Text>
              : <Button label={`${pet.name} does not take part`} onPress={() => setOpen('offer')} tone="soft" />}
          </>
        )}
        {stage === 'choosing' && <Text>The owner chooses now. Your days for the editing start with the choice.</Text>}
        {(stage === 'previews' || stage === 'editing') && shoot.deliverBy && <Text tone={tone === 'danger' ? 'danger' : 'body'}>{stage === 'previews' ? 'Send the previews' : 'Deliver the edited photos'} until {showDay(shoot.deliverBy)}. Each late day costs you {rupees(shoot.latePaise)}, up to {rupees(shoot.maxLatePaise)}.</Text>}
        {shoot.lateDays > 0 && stage !== 'over' && <Text tone="danger">{count(shoot.lateDays, 'day')} late</Text>}
        {stage === 'delivered' && shoot.duePaise > 0 && <Text>The owner still has {rupees(shoot.duePaise)} to pay before the photos open.</Text>}
      </Box>

      {stage === 'previews' && (
        <Box>
          <Strong>Previews</Strong>
          <Text tone="muted">Add small versions, at least {item.photos}. Do not send full size: owners can open previews before they paid.</Text>
          <View style={styles.photos}>
            {shoot.photos.map((photo, i) => <PrivatePhoto key={photo.id} label={`Photo ${i + 1}`} onRemove={() => tap(`photos/${photo.id}`, 'DELETE')} path={`${at}/photos/${photo.id}/preview`} />)}
          </View>
          {canPickFile ? <Button busy={busy} icon={ImagePlus} label="Add a preview" onPress={() => upload('photos')} tone="soft" /> : <Text tone="danger">This phone cannot add a photo here yet.</Text>}
          <Button disabled={busy || shoot.photos.length < item.photos} icon={Send} label={shoot.photos.length < item.photos ? `${item.photos - shoot.photos.length} more needed` : 'Send the previews'} onPress={() => setOpen('previews')} />
        </Box>
      )}
      {stage === 'editing' && <Finals at={at} busy={busy} onDeliver={() => setOpen('deliver')} onUpload={(photoId) => upload(`photos/${photoId}/final`)} shoot={shoot} />}
      {stage === 'delivered' && !shoot.areFilesDeleted && (
        <Box>
          <Strong>Delivered photos</Strong>
          <Text tone="muted">{shoot.allowsMarketing ? 'The owner allows you to show them. Add the best ones to your portfolio.' : 'The owner does not allow you to show them to others.'}</Text>
          {shoot.photos.filter(({ isChosen }) => isChosen).map((photo, i) => (
            <Row key={photo.id}>
              <PrivatePhoto label={`Photo ${i + 1}`} path={`${at}/photos/${photo.id}/preview`} />
              <Fill>
                <Text>Photo {i + 1}</Text>
                {photo.isInPortfolio ? <Text size="caption" tone="muted">In your portfolio</Text> : shoot.allowsMarketing && <Link label="Show as past work" onPress={() => setOpen({ photo })} />}
              </Fill>
            </Row>
          ))}
        </Box>
      )}

      <Box>
        <PetLine pet={pet} />
        {shoot.scares !== '' && <><Strong>Frightened by</Strong><Text>{shoot.scares}</Text></>}
        <Line name="Flash" strong={shoot.noFlash} value={shoot.noFlash ? 'No flash' : 'Allowed'} />
        <Line name="Treats" value={shoot.treatsAllowed ? 'Allowed' : 'Not allowed'} />
        <Line name="In the photos" value={`${count(shoot.animals, 'animal')}, ${shoot.people} ${shoot.people === 1 ? 'person' : 'people'}`} />
        <Line name="Show as past work" value={shoot.allowsMarketing ? 'Allowed by the owner' : 'Not allowed'} />
      </Box>
      {stage !== 'over' && <Customer address={shoot.address} customer={shoot.customer} />}
      <Box>
        <Text>{shootStyleNames[item.style]} · {item.minutes} minutes · {count(item.photos, 'edited photo')}</Text>
        {item.place === 'home' && !shoot.address && isBeforeAccept(stage) && <Text size="caption" tone="muted">In {shoot.city}. You see the address after you accept.</Text>}
        {item.meetingPoint !== '' && <Text>You meet here: {item.meetingPoint}</Text>}
        <Line name="Package" value={rupees(item.pricePaise)} />
        {shoot.extraPhotos > 0 && <Line name={count(shoot.extraPhotos, 'extra photo')} value={rupees(shoot.extraPaise)} />}
        {shoot.lateOffPaise > 0 && <Line name="Taken off for late days" value={`-${rupees(shoot.lateOffPaise)}`} />}
        <Line name="Total" strong value={rupees(shoot.totalPaise)} />
        <Line name="Paid" value={rupees(shoot.paidPaise)} />
        {shoot.refundPaise > 0 && <Line name="Given back" value={rupees(shoot.refundPaise)} />}
      </Box>
      {(shoot.changes.length > 0 || shoot.breaks.length > 0) && (
        <Box>
          {shoot.changes.map((one) => <Text key={one.at}>{one.by === 'customer' ? 'The owner' : 'You'} moved it for {weatherNames[one.weather].toLowerCase()}: {showTime(one.from)} to {showTime(one.to)}</Text>)}
          {shoot.breaks.map((one) => <Text key={one.startedAt}>Break {showClock(one.startedAt)}{one.endedAt ? ` to ${showClock(one.endedAt)}` : ', still going on'}</Text>)}
        </Box>
      )}
      {shoot.review && <Box><Strong>{`${shoot.review.rating} of 5 stars`}</Strong>{shoot.review.comment !== '' && <Text>{shoot.review.comment}</Text>}</Box>}
      {shoot.changesLeft > 0 && <Button label="New date for bad weather" onPress={() => setOpen('date')} tone="soft" />}
      {(isBefore || ['shooting', 'previews', 'choosing', 'editing'].includes(stage)) && <Button label="Cancel this session" onPress={() => setOpen('cancel')} tone="danger" />}
      {!isBeforeAccept(stage) && <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="soft" />}
    </Page>
  )
}
const isBeforeAccept = (stage: ShootDto['stage']) => stage === 'asked'

function Finals({ at, shoot, busy, onUpload, onDeliver }: { at: string; shoot: ShootDto; busy: boolean; onUpload: (photoId: string) => void; onDeliver: () => void }) {
  const chosen = shoot.photos.filter(({ isChosen }) => isChosen)
  const missing = chosen.filter(({ hasFinal }) => !hasFinal).length
  return (
    <Box>
      <Strong>Edited photos</Strong>
      <Text tone="muted">The owner chose {count(chosen.length, 'photo')}. Add the edited file for each one, as JPG or PNG.</Text>
      {shoot.choiceNote !== '' && <Text>The owner wishes: {shoot.choiceNote}</Text>}
      {chosen.map((photo, i) => (
        <Row key={photo.id}>
          <PrivatePhoto label={`Photo ${i + 1}`} path={`${at}/photos/${photo.id}/preview`} />
          <Fill>
            <Tag label={photo.hasFinal ? 'Edited photo is there' : 'Missing'} tone={photo.hasFinal ? 'success' : 'warning'} />
            {canPickFile && <Link disabled={busy} label={photo.hasFinal ? 'Take another file' : 'Add the edited photo'} onPress={() => onUpload(photo.id)} />}
          </Fill>
        </Row>
      ))}
      {!canPickFile && <Text tone="danger">This phone cannot add a photo here yet.</Text>}
      <Button busy={busy} disabled={missing > 0} icon={Send} label={missing ? `${missing} still missing` : 'Deliver the photos'} onPress={onDeliver} />
    </Box>
  )
}

function SureSheet({ title, about, button, onClose, onSend }: SheetProps & { title: string; about: string; button: string }) {
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={title}>
      <Text>{about}</Text>
      {problem('all')}
      <Button busy={busy} label={button} onPress={() => send({})} />
    </Sheet>
  )
}

function StartSheet({ pet, onClose, onSend }: SheetProps & { pet: string }) {
  const [code, setCode] = useState('')
  const [isRightPet, setRight] = useState(false)
  const { busy, errors, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`${pet} is here?`}>
      <Input error={errors.code} inputMode="numeric" label="The 4 digits the owner reads to you" maxLength={4} onChangeText={setCode} value={code} />
      <Check label={`This is ${pet}`} onChange={setRight} value={isRightPet} />
      {problem('isRightPet', 'all')}
      <Button busy={busy} label="Start the session" onPress={() => send({ code, isRightPet }, {
        ...(/^\d{4}$/.test(code) ? {} : { code: 'Enter the 4 digits.' }), ...(isRightPet ? {} : { isRightPet: `Check that this is ${pet}.` }),
      })} />
    </Sheet>
  )
}

const dayOptions = () => Array.from({ length: 14 }, (_, i) => addDays(today(), i)).map((day, i) => [day, i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : showDay(day).slice(0, -5)] as const)
/** Picks one of the free times of the photographer. */
function TimeChoice({ at, value, onChange }: { at: string; value: string; onChange: (startsAt: string) => void }) {
  const [day, setDay] = useState(addDays(today(), 1))
  const load = useCallback(() => api(`${at}/slots?day=${day}`, slotsSchema), [at, day])
  const { data, error, isLoading, reload } = useLoad(load)
  return (
    <>
      <Choices inBar label="Day" onPress={(next) => {
        setDay(next)
        onChange('')
      }} options={dayOptions()} value={day} />
      {isLoading ? <Loading /> : error || !data ? <Failed error={error ?? ''} onRetry={() => void reload()} />
      : data.length === 0 ? <Text>You have no free time on this day.</Text>
      : <Choices label="Time" onPress={onChange} options={data.map((one) => [one, showClock(one)] as const)} value={value} />}
    </>
  )
}

function DateSheet({ at, onClose, onSend }: SheetProps & { at: string }) {
  const [weather, setWeather] = useState<Weather>()
  const [startsAt, setStartsAt] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="Choose a new date">
      <Text tone="muted">Call the owner first. The owner sees the new date at once and can cancel for free if it does not fit.</Text>
      <Choices label="Why" onPress={setWeather} options={weathers.map((one) => [one, weatherNames[one]] as const)} value={weather} />
      {problem('weather')}
      <TimeChoice at={at} onChange={setStartsAt} value={startsAt} />
      {problem('startsAt', 'all')}
      <Button busy={busy} label="Move the session" onPress={() => send({ startsAt, weather }, { ...(weather ? {} : { weather: 'Choose the reason.' }), ...(startsAt ? {} : { startsAt: 'Choose a time.' }) })} />
    </Sheet>
  )
}

function OfferSheet({ at, shoot, onClose, onSend }: SheetProps & { at: string; shoot: ShootDto }) {
  const [way, setWay] = useState<'repeat' | 'refund'>(shoot.canRepeat ? 'repeat' : 'refund')
  const [startsAt, setStartsAt] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`${shoot.pet.name} does not take part?`}>
      <Text tone="muted">Try a break first. The owner has to agree in the app.</Text>
      {shoot.canRepeat && <Choices label="What you offer" onPress={setWay} options={[['repeat', 'A second try'], ['refund', 'Money back']] as const} value={way} />}
      {way === 'repeat' ? (
        <>
          <Text>One free second try of {repeatMinutesOf(shoot.package.minutes)} minutes. There is only one.</Text>
          <TimeChoice at={at} onChange={setStartsAt} value={startsAt} />
        </>
      ) : <Text>The session ends without photos. The owner gets {rupees(shoot.noPhotosBackPaise)} back: {NO_PHOTOS_BACK_BPS / 100}% of the price, at most what was paid.</Text>}
      {problem('startsAt', 'all')}
      <Button busy={busy} label="Ask the owner" onPress={() => send(way === 'repeat' ? { startsAt, way } : { way }, way === 'repeat' && !startsAt ? { startsAt: 'Choose a time.' } : {})} />
    </Sheet>
  )
}

function PhotoSheet({ at, photo, shoot, onClose, onSend }: SheetProps & { at: string; photo: ShootPhoto; shoot: ShootDto }) {
  const [words, setWords] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="Show it as past work?">
      <PrivatePhoto isLarge label={`Photo of ${shoot.pet.name}`} path={`${at}/photos/${photo.id}/preview`} />
      <Text>Everyone can see the edited photo in your portfolio. It goes away when the owner takes the permission back.</Text>
      <Input label="A few words (optional)" maxLength={120} onChangeText={setWords} value={words} />
      {problem('all')}
      <Button busy={busy} label="Add to the portfolio" onPress={() => send({ words })} />
    </Sheet>
  )
}

const styles = StyleSheet.create({ photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } })
