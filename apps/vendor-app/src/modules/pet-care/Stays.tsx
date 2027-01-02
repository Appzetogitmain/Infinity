import { useCallback, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { sizeNames, sizes, speciesNames, vaccineNames, vaccines, workNames } from '@shared/contracts/pet-care'
import type { Vaccine } from '@shared/contracts/pet-care'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { appetites, calendarSchema, energies, spaceInputSchema, spaceSchema, stayKinds, staySchema } from '@shared/contracts/pet-care/stays'
import type { Appetite, Energy, SpaceDto, StayDto, StayKind } from '@shared/contracts/pet-care/stays'
import { BedDouble, CalendarDays, Camera, FileHeart, Phone, Plus, Siren, TriangleAlert } from 'lucide-react-native'
import { Linking } from 'react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, MenuRow, Page, Row, Sheet, Strong, Tag, Text, Toggle, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { HealthSheet, useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { appetiteWords, energyWords, inForm, isStaying, maskClock, nightWords, rupees, showDay, showDays, showTime, stayTone, stayWords, timeLeft, toCount, toPaise, today, unitOf } from './model'
import { Check, Customer, Line, PetLine, PhotoField, Photos, ProblemSheet, WordsSheet } from './parts'
import { whyOf } from './why'

export function StayCard({ stay, onPress }: { stay: StayDto; onPress: () => void }) {
  const now = useNow()
  return (
    <Box alert={stay.status === 'requested' || stay.isUpdateMissing || stay.status === 'emergency'} onPress={onPress}>
      <Row>
        <Fill><Strong>{stay.pet.name}, {stay.isTrial ? 'trial day' : nightWords(stay.nights, stay.kind)}</Strong></Fill>
        <Tag label={stayWords[stay.status]} tone={stayTone(stay.status)} />
      </Row>
      <Text>{showDays(stay)}</Text>
      <Text size="caption" tone="muted">{stay.space.name} · {stay.customer.name || 'Customer'} · {stay.pack ? 'With a pack' : rupees(stay.totalPaise)}</Text>
      {stay.replyBy && <Text size="caption" tone="danger">Answer it: {timeLeft(stay.replyBy, now)}</Text>}
      {stay.isUpdateMissing && <Text size="caption" tone="danger">Today's update is missing. The owner waits for it.</Text>}
    </Box>
  )
}

/** Stays that wait or go on, the spaces, and what is free. */
export function Stays({ stays, error, onOpen, onSpaces, onCalendar }: { stays: StayDto[] | undefined; error: string | undefined; onOpen: (id: string) => void; onSpaces: () => void; onCalendar: () => void }) {
  const [isPast, setPast] = useState(false)
  const shown = (stays ?? []).filter(({ status }) => ['completed', 'declined', 'cancelled'].includes(status) === isPast)
  if (!isPast) shown.sort((a, b) => a.firstDay.localeCompare(b.firstDay))
  return (
    <>
      <Box>
        <MenuRow icon={BedDouble} onPress={onSpaces} sub="What you offer, for which pets, and the price" title="Spaces" />
        <MenuRow icon={CalendarDays} onPress={onCalendar} sub="Free places in the next days" title="Calendar" />
      </Box>
      <Choices label="Show" onPress={(value) => setPast(value === 'past')} options={[['now', 'Now and coming'], ['past', 'Past']] as const} value={isPast ? 'past' : 'now'} />
      {error ? <Text tone="danger">{error}</Text> : null}
      {!stays && !error && <Loading />}
      {stays && shown.length === 0 && <Empty icon={BedDouble}>{isPast ? 'Finished stays show here.' : 'No stays yet. Add a space, so that owners can find you.'}</Empty>}
      {shown.map((stay) => <StayCard key={stay.id} onPress={() => onOpen(stay.id)} stay={stay} />)}
    </>
  )
}

type Open = 'decline' | 'cancel' | 'checkIn' | 'notTaken' | 'update' | 'emergency' | 'extra' | 'trial' | 'ready' | 'return' | 'health' | 'problem'

/** One stay, with only the steps that can be taken now. */
export function StayPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/stays/${id}`
  const load = useCallback(() => api(at, staySchema), [at])
  const { data: stay, error, reload } = useLoad(load, 20_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const act = async (step: string, body: object = {}) => {
    await api(`${at}/${step}`, staySchema, { body, method: 'POST' })
    await Promise.all([reload(), onChanged()])
  }
  const tap = (step: string) => void run(() => act(step).catch((e: unknown) => say(whyOf(e))))
  const call = (phone: string) => void Linking.openURL(`tel:+91${phone}`).catch(() => say('This phone cannot open it.'))

  if (!stay) return <Page onBack={onBack} title="Stay">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status, pet, emergency } = stay
  const isCaring = status === 'checked_in' || status === 'in_care' || status === 'emergency'
  const isHere = isStaying(status) && !stay.returnedAt
  const send = (step: string) => (body: object) => act(step, body)
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'decline' ? <WordsSheet about="The owner reads this, and can look for another place." button="Decline" danger label="Why can you not take it?" onClose={close} onSend={(reason) => act('decline', { reason })} title="Decline this stay?" />
        : open === 'cancel' ? <WordsSheet about={stay.pack ? 'The day stays in the pack of the owner, and it counts on your record.' : 'The owner gets everything back, and it counts on your record.'} button="Cancel the stay" danger label="Why?" onClose={close} onSend={(reason) => act('cancel', { reason })} title="Cancel this stay?" />
        : open === 'checkIn' ? <ArrivalSheet onClose={close} onSend={send('check-in')} pet={pet.name} />
        : open === 'notTaken' ? <NotTakenSheet isInPack={stay.pack !== null} onClose={close} onSend={send('not-taken')} pet={pet.name} unit={unitOf[stay.kind]} />
        : open === 'update' ? <UpdateSheet onClose={close} onSend={send('updates')} pet={pet.name} />
        : open === 'emergency' ? <WordsSheet about={`Bring ${pet.name} to a vet first. Our team sees this at once. Call the owner too.`} button="Report the emergency" danger label="What happened?" onClose={close} onSend={(note) => act('emergency', { note })} title="Is it an emergency?" />
        : open === 'extra' ? <ChargeSheet limitPaise={emergency.limitPaise} onClose={close} onSend={send('extras')} />
        : open === 'trial' ? <TrialSheet onClose={close} onSend={send('trial')} stay={stay} />
        : open === 'ready' ? <ReadySheet onClose={close} onSend={send('ready')} pet={pet.name} />
        : open === 'return' ? <ReturnSheet onClose={close} onSend={send('return')} stay={stay} />
        : open === 'health' ? <HealthSheet at={at} onClose={close} pet={pet.name} />
        : open === 'problem' ? <ProblemSheet onClose={close} onSent={close} orderId={id} path={path} />
        : undefined
      }
      title={`Stay of ${pet.name}`}
    >
      <Box alert={status === 'requested' || status === 'emergency'}>
        <Row>
          <Fill><Strong>{showDays(stay)}</Strong></Fill>
          <Tag label={stayWords[status]} tone={stayTone(status)} />
        </Row>
        <Text tone="muted">{stay.space.name} · {workNames[stay.kind]}, {nightWords(stay.nights, stay.kind)}</Text>
        {stay.replyBy && <Text tone="danger">{timeLeft(stay.replyBy, now)} to answer. After that it is declined by itself.</Text>}
        {stay.payBy && <Text>The owner has until {showTime(stay.payBy)} to pay. The place is kept for them.</Text>}
        {stay.cancelReason ? <Text tone="muted">{stay.cancelReason}</Text> : null}
        {status === 'requested' && (
          <>
            <Button busy={busy} label="Accept" onPress={() => tap('accept')} />
            <Button label="Decline" onPress={() => setOpen('decline')} tone="danger" />
          </>
        )}
        {status === 'confirmed' && stay.firstDay <= today() && <Button label={`${pet.name} is here`} onPress={() => setOpen('checkIn')} />}
        {stay.isUpdateMissing && <Text tone="danger">Today's update is missing. Our team calls you when it does not come.</Text>}
        {isCaring && <Button icon={Camera} label="Send an update" onPress={() => setOpen('update')} />}
        {status === 'emergency' && <Button busy={busy} label="The emergency is over" onPress={() => tap('emergency-over')} tone="soft" />}
        {stay.isTrial && !stay.trial && isCaring && <Text>This is the first day of {pet.name} here. See how it is with the others, then write the result.</Text>}
        {stay.kind === 'daycare' && isCaring && <Button label={stay.trial ? 'Change the trial result' : 'Write the trial result'} onPress={() => setOpen('trial')} tone="soft" />}
        {isCaring && !(stay.isTrial && !stay.trial) && <Button label="Ready to go home" onPress={() => setOpen('ready')} tone="soft" />}
        {status === 'ready_for_pickup' && !stay.returnedAt && <Button label={`Give ${pet.name} back`} onPress={() => setOpen('return')} />}
        {status === 'ready_for_pickup' && stay.returnedAt && <Text>Handed to {stay.returnedTo}, {showTime(stay.returnedAt)}. The owner confirms it, or it ends by itself after a day.</Text>}
      </Box>

      <Box>
        <PetLine pet={pet} />
        {stay.trial && <Text>{stay.trial.result === 'passed' ? `Group: ${sizeNames[pet.size].toLowerCase()}, ${energyWords[stay.trial.energy].toLowerCase()}.` : 'The trial was not passed.'} {stay.trial.note}</Text>}
        <Strong>Food</Strong>
        <Text>{stay.foodPlan}</Text>
        {stay.medicine ? <><Strong>Medicine</Strong><Text>{stay.medicine}</Text></> : null}
        {stay.note ? <Text>{stay.note}</Text> : null}
        {!['completed', 'declined', 'cancelled'].includes(status) && <Button icon={FileHeart} label="See the health records" onPress={() => setOpen('health')} tone="soft" />}
      </Box>
      <Customer address={null} customer={stay.customer} isNew={stay.status === 'requested'} />
      <Box alert={status === 'emergency'}>
        <Strong>In an emergency</Strong>
        <Text>{emergency.vetName}</Text>
        <Button icon={Phone} label={`Call the vet, ${emergency.vetPhone}`} onPress={() => call(emergency.vetPhone)} tone="soft" />
        <Text size="caption" tone="muted">You may pay the vet up to {rupees(emergency.limitPaise)} without asking. Add the bill here and you get it back.</Text>
        {isCaring && status !== 'emergency' && <Button icon={Siren} label="Report an emergency" onPress={() => setOpen('emergency')} tone="danger" />}
      </Box>
      <Heading>Who may be called or collect</Heading>
      <Box>
        {stay.contacts.map((one) => (
          <Row key={one.id}>
            <Fill><Strong>{one.name}</Strong><Text size="caption" tone="muted">{[one.isBackup && 'Call when the owner does not answer', one.mayCollect ? 'May collect' : 'May not collect'].filter(Boolean).join(' · ')}</Text></Fill>
            {one.phone ? <Link label={one.phone} onPress={() => call(one.phone)} /> : null}
          </Row>
        ))}
      </Box>

      {stay.updates.length > 0 && <Heading>Updates</Heading>}
      {stay.updates.map((update) => (
        <Box key={update.id}>
          <Row><Fill><Strong>{showTime(update.createdAt)}</Strong></Fill><Text size="caption" tone="muted">{appetiteWords[update.ate]}</Text></Row>
          <Text>{update.note}</Text>
          <Photos photos={update.photos} />
        </Box>
      ))}
      {stay.handoverNote ? <Box><Strong>What came with {pet.name}</Strong><Text>{stay.handoverNote}</Text><Photos photos={stay.handoverPhotos} /></Box> : null}
      {stay.report ? <Box><Strong>How the stay was</Strong><Text>{stay.report}</Text><Photos photos={stay.returnPhotos} /></Box> : null}

      <Heading>Bill</Heading>
      <Box>
        {stay.pack && <Text>Paid with a day of the pack "{stay.pack.name}". You earn it when the pet arrives.</Text>}
        {stay.lines.filter((line) => line.status !== 'rejected').map((line) => (
          <Line key={line.id} name={line.status === 'proposed' ? `${line.name} (waits for the owner)` : line.name} value={rupees(line.amountPaise)} />
        ))}
        <Line name="Total" strong value={rupees(stay.totalPaise)} />
        {stay.paidPaise > 0 && <Line name="Paid online" value={rupees(stay.paidPaise)} />}
        {stay.refundPaise > 0 && <Line name="Given back" value={rupees(stay.refundPaise)} />}
        {stay.duePaise > 0 && <Line name="Open now" value={rupees(stay.duePaise)} />}
        {stay.isPaymentLate && <Text size="caption" tone="muted">The owner is late with a week. Our team calls them, and you are paid for every night.</Text>}
        {isHere && <Button icon={Plus} label="Add a vet bill or an extra" onPress={() => setOpen('extra')} tone="soft" />}
      </Box>
      {stay.review && <Box><Strong>{stay.review.rating} of 5 stars</Strong>{stay.review.comment ? <Text>{stay.review.comment}</Text> : null}</Box>}
      {status === 'confirmed' && stay.firstDay <= today() && <Link label="The pet does not stay" onPress={() => setOpen('notTaken')} />}
      {['accepted', 'confirmed'].includes(status) && <Link danger label="Cancel this stay" onPress={() => setOpen('cancel')} />}
      {['confirmed', 'completed'].includes(status) || isStaying(status) ? <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="danger" /> : null}
    </Page>
  )
}

const PHOTO = 'Add a photo.'
function ArrivalSheet({ pet, onClose, onSend }: SheetProps & { pet: string }) {
  const [code, setCode] = useState('')
  const [isRightPet, setRight] = useState(false)
  const [isVaccinationChecked, setVaccination] = useState(false)
  const [handoverNote, setNote] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  const save = () =>
    send({ code, handoverNote, isRightPet, isVaccinationChecked, photos }, {
      ...(/^\d{4}$/.test(code) ? {} : { code: 'Enter the 4 digits the owner reads to you.' }),
      ...(isRightPet ? {} : { isRightPet: `Check that this is ${pet}.` }),
      ...(isVaccinationChecked ? {} : { isVaccinationChecked: 'Look at the vaccination paper first.' }),
      ...(handoverNote.trim().length >= 3 ? {} : { handoverNote: `Write what came with ${pet}.` }),
      ...(photos.length ? {} : { photos: PHOTO }),
    })
  return (
    <Sheet onClose={onClose} title={`${pet} is here`}>
      <Input keyboardType="number-pad" label="Code of the owner" maxLength={4} onChangeText={setCode} value={code} />
      {problem('code')}
      <Check label={`I checked that this is ${pet}`} onChange={setRight} value={isRightPet} />
      {problem('isRightPet')}
      <Check label="I looked at the vaccination paper" onChange={setVaccination} value={isVaccinationChecked} />
      {problem('isVaccinationChecked')}
      <Input label="Food, medicine and things that came along" maxLength={1000} multiline onChangeText={setNote} value={handoverNote} />
      {problem('handoverNote')}
      <PhotoField label="How the pet looks now" onChange={setPhotos} photos={photos} />
      {problem('photos', 'all')}
      <Button busy={busy} label="Start the stay" onPress={save} />
    </Sheet>
  )
}

function NotTakenSheet({ pet, unit, isInPack, onClose, onSend }: SheetProps & { pet: string; unit: string; isInPack: boolean }) {
  const [why, setWhy] = useState<'no_show' | 'not_safe'>()
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`${pet} does not stay?`}>
      <Text tone="muted">The stay ends. {isInPack ? 'The day stays in the pack of the owner.' : `You keep one ${unit}, and the owner gets the rest back.`}</Text>
      <Choices label="Why" onPress={setWhy} options={[['no_show', 'Nobody came'], ['not_safe', 'I cannot take the pet safely']] as const} value={why} />
      <Input label="What the owner should know" maxLength={300} multiline onChangeText={setNote} value={note} />
      {problem('why', 'note', 'all')}
      <Button busy={busy} label="End the stay" onPress={() => send({ note, why }, { ...(why ? {} : { why: 'Choose a reason.' }), ...(note.trim().length < 3 ? { note: 'Write what happened.' } : {}) })} tone="danger" />
    </Sheet>
  )
}

const ateOptions = appetites.map((one) => [one, appetiteWords[one]] as const)
function UpdateSheet({ pet, onClose, onSend }: SheetProps & { pet: string }) {
  const [ate, setAte] = useState<Appetite>()
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`How is ${pet} today?`}>
      <Choices label="Food" onPress={setAte} options={ateOptions} value={ate} />
      <Input label="How the day was" maxLength={1000} multiline onChangeText={setNote} value={note} />
      <PhotoField label="A photo of today" onChange={setPhotos} photos={photos} />
      {problem('ate', 'note', 'photos', 'all')}
      <Button busy={busy} label="Send to the owner" onPress={() => send({ ate, note, photos }, { ...(ate ? {} : { ate: 'Choose how it ate.' }), ...(note.trim().length < 3 ? { note: 'Write how the day was.' } : {}), ...(photos.length ? {} : { photos: PHOTO }) })} />
    </Sheet>
  )
}

const energyOptions = energies.map((one) => [one, energyWords[one]] as const)
/** Without a passed trial the pet cannot come again. The owner reads the note. */
function TrialSheet({ stay: { pet, trial }, onClose, onSend }: SheetProps & { stay: StayDto }) {
  const [result, setResult] = useState(trial?.result)
  const [energy, setEnergy] = useState<Energy | undefined>(trial?.energy)
  const [note, setNote] = useState(trial?.note ?? '')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`How was ${pet.name} with the others?`}>
      <Choices label="Result" onPress={setResult} options={[['passed', 'Can join a group'], ['failed', 'Cannot come again']] as const} value={result} />
      <Choices label="Energy, for the right group" onPress={setEnergy} options={energyOptions} value={energy} />
      <Input label="What you saw. The owner reads it." maxLength={500} multiline onChangeText={setNote} value={note} />
      {problem('result', 'energy', 'note', 'all')}
      <Button busy={busy} label="Save" onPress={() => send({ energy, note, result }, { ...(result ? {} : { result: 'Choose the result.' }), ...(energy ? {} : { energy: 'Choose calm or active.' }), ...(note.trim().length < 3 ? { note: 'Write what you saw.' } : {}) })} />
    </Sheet>
  )
}

function ChargeSheet({ limitPaise, onClose, onSend }: SheetProps & { limitPaise: number }) {
  const [kind, setKind] = useState<'vet' | 'extra'>('vet')
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [receipt, setReceipt] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  const amountPaise = toPaise(amount)
  return (
    <Sheet onClose={onClose} title="Add to the bill">
      <Choices label="What it is" onPress={setKind} options={[['vet', 'I paid a vet'], ['extra', 'Something else']] as const} value={kind} />
      <Text tone="muted">{kind === 'vet' ? `Up to ${rupees(limitPaise)} in all is on the bill at once. Above that the owner agrees first.` : 'It counts only after the owner has agreed in the app.'}</Text>
      <Input label="What for" maxLength={80} onChangeText={setName} value={name} />
      <Input keyboardType="decimal-pad" label="Amount (₹)" maxLength={8} onChangeText={setAmount} value={amount} />
      {kind === 'vet' && <PhotoField label="Photo of the receipt" max={1} onChange={setReceipt} photos={receipt} />}
      {problem('name', 'amountPaise', 'receipt', 'all')}
      <Button
        busy={busy}
        label="Add it"
        onPress={() => send({ amountPaise, kind, name, receipt: kind === 'vet' ? (receipt[0] ?? '') : '' }, {
          ...(name.trim().length < 2 ? { name: 'Say what it is for.' } : {}), ...(amountPaise ? {} : { amountPaise: 'Enter an amount in rupees, such as 250.' }),
          ...(kind === 'vet' && !receipt.length ? { receipt: 'Add a photo of the receipt.' } : {}),
        })}
      />
    </Sheet>
  )
}

function ReadySheet({ pet, onClose, onSend }: SheetProps & { pet: string }) {
  const [report, setReport] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`${pet} is ready to go home`}>
      <Text tone="muted">The owner then sees the code for the pickup.</Text>
      <Input label="How the stay was, and how the pet is now" maxLength={2000} multiline onChangeText={setReport} value={report} />
      <PhotoField label="Photos (optional)" onChange={setPhotos} photos={photos} />
      {problem('report', 'all')}
      <Button busy={busy} label="Tell the owner" onPress={() => send({ photos, report }, report.trim().length < 3 ? { report: 'Write how the stay was.' } : {})} />
    </Sheet>
  )
}

const OWNER = 'owner'
/** Only the owner and people who may collect can be chosen. */
function ReturnSheet({ stay, onClose, onSend }: SheetProps & { stay: StayDto }) {
  const [who, setWho] = useState<string>()
  const [code, setCode] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  const options = [[OWNER, `${stay.customer.name || 'The owner'} (owner)`] as const, ...stay.contacts.filter(({ mayCollect }) => mayCollect).map(({ id, name }) => [id, name] as const)]
  return (
    <Sheet onClose={onClose} title={`Who collects ${stay.pet.name}?`}>
      <Text tone="muted">Ask for a paper with the name. Someone who is not here may not take the pet: call the owner.</Text>
      <Choices label="Collected by" onPress={setWho} options={options} value={who} />
      <Input keyboardType="number-pad" label="Code from the owner's app" maxLength={4} onChangeText={setCode} value={code} />
      {problem('who', 'code', 'all')}
      <Button busy={busy} label="Give the pet back" onPress={() => send({ code, contactId: who === OWNER ? null : who }, { ...(who ? {} : { who: 'Choose who collects the pet.' }), ...(/^\d{4}$/.test(code) ? {} : { code: 'Enter the 4-digit code.' }) })} />
    </Sheet>
  )
}

/* ---------- Spaces ---------- */

const spacesSchema = z.array(spaceSchema)
export function SpacesPage({ path, provider, onBack }: { path: string; provider: OwnedProviderDto; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/spaces`, spacesSchema), [path])
  const { data: spaces, error, reload } = useLoad(load)
  const [open, setOpen] = useState<SpaceDto | 'new'>()
  if (open) {
    return (
      <SpaceForm
        onBack={() => setOpen(undefined)}
        onDone={async () => {
          await reload()
          setOpen(undefined)
        }}
        path={path}
        provider={provider}
        space={open === 'new' ? undefined : open}
      />
    )
  }
  return (
    <Page onBack={onBack} title="Spaces">
      <Text tone="muted">A space is a kind of place you offer, such as a garden room, a cat room or a full day of daycare. Owners see the ones that are free on their days.</Text>
      {!spaces && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {spaces?.length === 0 && <Empty icon={BedDouble}>Add your first space. Without one, nobody can ask for a stay.</Empty>}
      {spaces?.map((space) => (
        <Box key={space.id} onPress={() => setOpen(space)}>
          <Row><Fill><Strong>{space.name}</Strong></Fill>{!space.isActive && <Tag label="Switched off" />}</Row>
          <Text>{workNames[space.kind]} · {rupees(space.pricePaise)} a {unitOf[space.kind]} · {space.count === 1 ? '1 pet' : `${space.count} pets`}</Text>
          <Text size="caption" tone="muted">{space.species.map((kind) => speciesNames[kind]).join(', ')} · {space.sizes.map((size) => sizeNames[size].toLowerCase()).join(', ')}</Text>
        </Box>
      ))}
      {spaces && <Button icon={Plus} label="Add a space" onPress={() => setOpen('new')} />}
    </Page>
  )
}

const toggled = <T,>(list: readonly T[], one: T) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one])
const askedVaccines = vaccines.filter((one) => one !== 'rabies').map((one) => [one, vaccineNames[one]] as const)

function SpaceForm({ path, provider, space, onBack, onDone }: { path: string; provider: OwnedProviderDto; space: SpaceDto | undefined; onBack: () => void; onDone: () => Promise<void> }) {
  const say = useSay()
  const [values, setValues] = useState({
    about: space?.about ?? '', closesAt: space?.closesAt ?? '19:00', count: String(space?.count ?? 1), late: inForm(space?.lateFeePaise ?? 0), name: space?.name ?? '',
    opensAt: space?.opensAt ?? '09:00', price: space ? inForm(space.pricePaise) : '',
  })
  const kinds = stayKinds.filter((one) => provider.works.includes(one))
  const [kind, setKind] = useState<StayKind>(space?.kind ?? kinds[0] ?? 'boarding')
  const [animals, setAnimals] = useState(space?.species ?? provider.species.slice(0, 1))
  const [fits, setFits] = useState(space?.sizes ?? [...sizes])
  const [asked, setAsked] = useState<Vaccine[]>(space?.vaccines ?? [])
  const [photos, setPhotos] = useState(space?.photos ?? [])
  const [isActive, setActive] = useState(space?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  /** A message goes away once its field is changed. */
  const corrected = (name: string) => setErrors((now) => ({ ...now, [name]: '', all: '' }))
  const problem = (...names: string[]) => names.filter((name) => errors[name]).map((name) => <Text key={name} size="caption" tone="danger">{errors[name]}</Text>)
  const field = (name: keyof typeof values, label: string, error: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: name === 'opensAt' || name === 'closesAt' ? maskClock(next) : next }))
      corrected(error)
    }} {...(errors[error] ? { error: errors[error] } : {})} />
  )
  const save = () =>
    run(async () => {
      const checked = spaceInputSchema.safeParse({
        about: values.about, closesAt: values.closesAt, count: toCount(values.count), isActive, kind, lateFeePaise: toPaise(values.late), name: values.name,
        opensAt: values.opensAt, photos, pricePaise: toPaise(values.price), sizes: fits, species: animals, vaccines: asked,
      })
      if (!checked.success) {
        const wrong = Object.fromEntries([...checked.error.issues].reverse().map(({ path: [key], message }) => [String(key), message]))
        return setErrors({
          ...wrong,
          ...(toPaise(values.price) === undefined ? { pricePaise: 'Enter a price in rupees, such as 600.' } : {}),
          ...(toPaise(values.late) === undefined ? { lateFeePaise: 'Enter rupees. 0 if there is none.' } : {}),
          ...(toCount(values.count) === undefined ? { count: 'Enter a number, at least 1.' } : {}),
          all: 'Please correct the fields above.',
        })
      }
      try {
        await api(`${path}/spaces${space ? `/${space.id}` : ''}`, spaceSchema, { body: checked.data, method: space ? 'PUT' : 'POST' })
        say('Saved.', 'success')
        await onDone()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })
  return (
    <Page onBack={onBack} title={space ? space.name : 'New space'}>
      {!space && kinds.length > 1 && <Choices label="For" onPress={setKind} options={kinds.map((one) => [one, workNames[one]] as const)} value={kind} />}
      {field('name', 'Name customers see', 'name', { maxLength: 80, placeholder: kind === 'daycare' ? 'Full day' : 'Garden room' })}
      {field('about', 'What it is like (optional)', 'about', { maxLength: 500, multiline: true })}
      <Choices label="Animals" onPress={(kind) => {
        setAnimals((now) => toggled(now, kind))
        corrected('species')
      }} options={provider.species.map((kind) => [kind, speciesNames[kind]] as const)} value={animals} />
      {problem('species')}
      <Choices label="Sizes" onPress={(size) => {
        setFits((now) => toggled(now, size))
        corrected('sizes')
      }} options={sizes.map((size) => [size, sizeNames[size]] as const)} value={fits} />
      {problem('sizes')}
      <Row>
        <Fill>{field('count', 'Pets at the same time', 'count', { keyboardType: 'number-pad', maxLength: 3 })}</Fill>
        <Fill>{field('price', `Price for a ${unitOf[kind]} (₹)`, 'pricePaise', { keyboardType: 'decimal-pad', maxLength: 8 })}</Fill>
      </Row>
      <Row>
        <Fill>{field('opensAt', 'Bring from', 'opensAt', { keyboardType: 'number-pad', maxLength: 5 })}</Fill>
        <Fill>{field('closesAt', 'Collect until', 'closesAt', { keyboardType: 'number-pad', maxLength: 5 })}</Fill>
      </Row>
      {field('late', 'Fee for a late pickup (₹)', 'lateFeePaise', { keyboardType: 'decimal-pad', maxLength: 8 })}
      <Text size="caption" tone="muted">It counts from an hour after closing time. Another day costs another {unitOf[kind]}.{kind === 'daycare' ? ' Count only as many pets as your team can watch.' : ''}</Text>
      <Choices label="Vaccinations you ask for, besides rabies for dogs and cats" onPress={(one) => setAsked((now) => toggled(now, one))} options={askedVaccines} value={asked} />
      <PhotoField label="Photos of the space" onChange={setPhotos} photos={photos} />
      <Box>
        <Row>
          <Fill><Strong>Owners can ask for it</Strong><Text size="caption" tone="muted">Stays you already have stay as they are.</Text></Fill>
          <Toggle label="Owners can ask for it" onChange={setActive} value={isActive} />
        </Row>
      </Box>
      {problem('photos', 'all')}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}

export function CalendarPage({ path, onBack }: { path: string; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/calendar?from=${today()}`, calendarSchema), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} title="Free places">
      <Text tone="muted">For each night or day, from today on.</Text>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.spaces.length === 0 && <Empty icon={CalendarDays}>Add a space first.</Empty>}
      {data?.spaces.map((space) => (
        <Box key={space.id}>
          <Strong>{space.name}, {workNames[space.kind].toLowerCase()}</Strong>
          {data.days.map((day, i) => <Line key={day} name={showDay(day)} value={space.free[i] === 0 ? 'Full' : `${space.free[i]} of ${space.count} free`} />)}
        </Box>
      ))}
    </Page>
  )
}
