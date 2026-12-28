import { useCallback, useState } from 'react'
import { dayPartHours, farmAnimalNames, farmServiceNames, farmVisitSchema, treatmentInputSchema } from '@shared/contracts/pet-care/livestock'
import type { FarmVisitDto, TreatmentDto } from '@shared/contracts/pet-care/livestock'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { IndianRupee, MapPin, Plus, TriangleAlert } from 'lucide-react-native'
import { api } from '../../api'
import { locate } from '../../location'
import { Box, Button, Failed, Fill, Heading, Link, Loading, Page, Row, Sheet, Stars, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { forget, keepAndSend, sendNow, useWaiting } from './LivestockQueue'
import { ConfirmSheet, FinishSheet, RefuseSheet, TreatmentSheet } from './LivestockSheets'
import type { FarmStep } from './livestockFarm'
import { bookingWords, isOpen, rupees, showDay, showTime, timeLeft, today, toneOf } from './model'
import { Customer, Line, Photos, ProblemSheet, WordsSheet } from './parts'
import { whyOf } from './why'

export const farmWords = { ...bookingWords, checked_in: 'At the farm', in_service: 'At the farm', no_show: 'Nobody was there' }
export const herdWords = ({ animal, count }: Pick<FarmVisitDto['herd'], 'animal' | 'count'>) => `${count} ${farmAnimalNames[animal].toLowerCase()}`
export const whenWords = ({ startsAt, wish }: Pick<FarmVisitDto, 'startsAt' | 'wish'>) =>
  startsAt ? showTime(startsAt) : wish ? `${showDay(wish.day)}, ${wish.part} (${dayPartHours[wish.part].join(' to ')})` : 'as soon as possible'

/** The place of the phone, when it knows it quickly. The check-in never waits for it. */
const placeNow = () => Promise.race([locate(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 5_000))]).catch(() => null)

type Open = 'confirm' | 'decline' | 'cancel' | 'refuse' | 'treat' | 'finish' | 'cash' | 'noShow' | 'problem'
const stepWords: Record<FarmStep, string> = { arrive: 'The arrival', notes: 'A treatment', finish: 'The end of the visit' }

/** Enough to know which one it is, and to copy it when our server never takes it. */
const noteWords = (body: object) => {
  const { success, data } = treatmentInputSchema.safeParse(body)
  return success ? [data.animal || 'The whole group', data.finding, data.treatment, data.medicine && `${data.medicine.name}, ${data.medicine.dose}`].filter(Boolean).join(' · ') : ''
}

/** One farm visit. The arrival, the treatments and the end also work without network. */
export function FarmVisitPage({ path, provider, id, known, onBack, onChanged }: { path: string; provider: OwnedProviderDto; id: string; known: FarmVisitDto | undefined; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/farm-visits/${id}`
  const load = useCallback(() => api(at, farmVisitSchema), [at])
  const { data, error, reload } = useLoad(load, 15_000, at)
  const visit = data ?? known
  const waiting = useWaiting(at)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const refresh = () => Promise.all([reload(), onChanged()])
  const act = async (step: string, body: object = {}) => {
    await api(`${at}/${step}`, farmVisitSchema, { body, method: 'POST' })
    await refresh()
  }
  /** Safe on the phone first. Without network that is enough for now. */
  const keep = async (step: FarmStep, body: object, noteId?: string) => {
    const result = await keepAndSend(at, step, body, noteId)
    if (result === 'sent') say('Saved.', 'success')
    else if (result === 'waits') say('Saved on this phone. It is sent when there is network.', 'success')
    else say('Our server did not take it. See the reason on this page.')
    void refresh()
  }
  const arrive = () => void run(async () => {
    const time = new Date().toISOString()
    await keep('arrive', { at: time, location: await placeNow() }).catch((e: unknown) => say(whyOf(e)))
  })

  if (!visit) return <Page onBack={onBack} title="Farm visit">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status, herd } = visit
  const has = (step: FarmStep) => waiting.some((item) => item.step === step && !item.error)
  const isHere = status === 'checked_in' || status === 'in_service' || (status === 'confirmed' && has('arrive'))
  const isEnding = has('finish')
  const isRegistered = provider.registrationUntil !== null && provider.registrationUntil >= today()
  const isDay = visit.startsAt !== null && today(new Date(visit.startsAt)) <= today()
  const noteCount = visit.notes.length + waiting.filter(({ step }) => step === 'notes').length
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'confirm' ? <ConfirmSheet onClose={close} onSend={(body) => act('confirm', body)} visit={visit} />
        : open === 'decline' ? <WordsSheet about="The owner reads this, and can ask another vet." button="Decline" danger label="Why can you not come?" onClose={close} onSend={(reason) => act('decline', { reason })} title="Decline this visit?" />
        : open === 'cancel' ? <WordsSheet about="The owner gets everything back." button="Cancel the visit" danger label="Why?" onClose={close} onSend={(reason) => act('cancel', { reason })} title="Cancel this visit?" />
        : open === 'refuse' ? <RefuseSheet keptPaise={visit.visitFeePaise + visit.travelPaise} onClose={close} onSend={(body) => act('refuse', body)} />
        : open === 'treat' ? <TreatmentSheet onClose={close} onSend={(body, noteId) => keep('notes', body, noteId)} tags={herd.tags} />
        : open === 'finish' ? <FinishSheet isRegistered={isRegistered} noteCount={noteCount} onClose={close} onSend={(body) => keep('finish', body)} />
        : open === 'problem' ? <ProblemSheet onClose={close} onSent={close} orderId={id} path={path} />
        : open === 'cash' ? (
          <Sheet onClose={close} title="Did you get the cash?">
            <Text>The owner sees that {rupees(visit.duePaise)} was paid to you. This cannot be undone here.</Text>
            <Button busy={busy} icon={IndianRupee} label={`Yes, I got ${rupees(visit.duePaise)}`} onPress={() => void run(() => act('cash', { amountPaise: visit.duePaise }).catch((e: unknown) => say(whyOf(e))).then(close))} />
          </Sheet>
        ) : open === 'noShow' ? (
          <Sheet onClose={close} title="Was nobody there?">
            <Text>Call the owner first. The visit ends, and of a payment you keep the visit fee and the travel fee.</Text>
            <Button busy={busy} label="Yes, nobody was there" onPress={() => void run(() => act('no-show').catch((e: unknown) => say(whyOf(e))).then(close))} tone="danger" />
          </Sheet>
        ) : undefined
      }
      title={herdWords(herd)}
    >
      {error && data === undefined ? <Text tone="danger">{error}</Text> : null}
      {waiting.length > 0 && (
        <Box alert>
          <Strong>Waiting to be sent</Strong>
          {waiting.map((item) => (
            <Row key={item.id}>
              <Fill><Text>{stepWords[item.step]}</Text>{item.step === 'notes' ? <Text size="caption" tone="muted">{noteWords(item.body)}</Text> : null}{item.error ? <Text size="caption" tone="danger">{item.error}</Text> : null}</Fill>
              {item.error ? <Link danger label="Remove" onPress={() => void forget(item.id).catch((e: unknown) => say(whyOf(e)))} /> : null}
            </Row>
          ))}
          <Text size="caption" tone="muted">Safe on this phone. Do not log out before it is sent.</Text>
          <Button busy={busy} label="Send now" onPress={() => void run(() => sendNow().then(refresh).catch((e: unknown) => say(whyOf(e))))} tone="soft" />
        </Box>
      )}
      <Box alert={status === 'requested'}>
        <Row>
          <Fill><Strong>{whenWords(visit)}</Strong></Fill>
          <Tag label={isHere && !isEnding ? 'At the farm' : isEnding ? 'Finished' : farmWords[status]} tone={toneOf(status)} />
        </Row>
        <Text>{farmServiceNames[visit.kind]}{visit.isUrgent ? ', urgent' : ''}</Text>
        <Text tone="muted">{[herd.farmName, visit.city, `${visit.distanceKm} km`, `about ${visit.travelMinutes} min`].filter(Boolean).join(' · ')}</Text>
        {visit.isOutbreak && <Text tone="danger">Several animals fell ill or died within a few days. It can be a disease that must be reported. The owner was shown the government helpline.</Text>}
        {visit.replyBy && <Text tone="danger">{timeLeft(visit.replyBy, now)} to answer. After that it is declined by itself.</Text>}
        {visit.cancelReason ? <Text tone="muted">{visit.cancelReason}</Text> : null}
        {status === 'requested' && <Button label="Accept with a time" onPress={() => setOpen('confirm')} />}
        {status === 'requested' && <Button label="Decline" onPress={() => setOpen('decline')} tone="danger" />}
        {status === 'confirmed' && !isHere && isDay && <Button busy={busy} icon={MapPin} label="I am at the farm" onPress={arrive} />}
        {isHere && !isEnding && isRegistered && <Button icon={Plus} label="Add a treatment" onPress={() => setOpen('treat')} />}
        {isHere && !isEnding && !isRegistered && <Text tone="danger">Your registration has ended, so no treatment can be saved. Send your new paper first.</Text>}
        {isHere && !isEnding && <Button label="Finish the visit" onPress={() => setOpen('finish')} tone="soft" />}
        {visit.duePaise > 0 && (status === 'checked_in' || status === 'in_service' || status === 'completed') && <Button icon={IndianRupee} label={`Take ${rupees(visit.duePaise)} in cash`} onPress={() => setOpen('cash')} tone="soft" />}
        {status === 'checked_in' && !isEnding && <Button label="It cannot be done" onPress={() => setOpen('refuse')} tone="danger" />}
      </Box>

      {(visit.problem !== '' || visit.photos.length > 0) && (
        <Box>
          <Strong>What the owner says</Strong>
          <Text>{visit.problem || 'Only photos.'}</Text>
          {herd.tags.length > 0 && <Text tone="muted">Tags: {herd.tags.join(', ')}</Text>}
          <Photos photos={visit.photos} />
        </Box>
      )}
      {status !== 'declined' && status !== 'cancelled' && <Customer address={isOpen(status) ? visit.address : null} customer={visit.customer} />}

      {visit.notes.length > 0 && <Heading>Treatments</Heading>}
      {visit.notes.map((note) => <Treatment key={note.id} note={note} />)}
      {(visit.advice !== '' || visit.followUpOn) && (
        <Box>
          <Strong>Advice</Strong>
          {visit.advice !== '' && <Text>{visit.advice}</Text>}
          {visit.followUpOn && <Text tone="muted">Next visit: {showDay(visit.followUpOn)}</Text>}
        </Box>
      )}
      <Box>
        <Line name="Visit fee" value={rupees(visit.visitFeePaise)} />
        {visit.animalsPaise > 0 && <Line name={`For ${herd.count} animals`} value={rupees(visit.animalsPaise)} />}
        <Line name="Travel" value={rupees(visit.travelPaise)} />
        <Line name="Total" strong value={rupees(visit.totalPaise)} />
        {visit.paidOnlinePaise > 0 && <Line name="Paid online" value={rupees(visit.paidOnlinePaise)} />}
        {visit.paidCashPaise > 0 && <Line name="Paid in cash" value={rupees(visit.paidCashPaise)} />}
        {visit.refundPaise > 0 && <Line name="Given back" value={rupees(visit.refundPaise)} />}
        {visit.duePaise > 0 && <Line name="Still to pay" value={rupees(visit.duePaise)} />}
      </Box>
      {visit.review && <Box><Stars value={visit.review.rating} />{visit.review.comment !== '' && <Text>{visit.review.comment}</Text>}</Box>}
      {status === 'confirmed' && !isHere && visit.startsAt && Date.parse(visit.startsAt) <= now && <Link label="Nobody was there" onPress={() => setOpen('noShow')} />}
      {status === 'confirmed' && !isHere && <Link danger label="Cancel this visit" onPress={() => setOpen('cancel')} />}
      {visit.startsAt && <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="danger" />}
    </Page>
  )
}

const Treatment = ({ note: { animal, finding, treatment, medicine, madeAt } }: { note: TreatmentDto }) => (
  <Box>
    <Strong>{animal || 'The whole group'}</Strong>
    {finding !== '' && <Text>{finding}</Text>}
    {treatment !== '' && <Text>{treatment}</Text>}
    {medicine && <Text>{medicine.name}, {medicine.dose}{medicine.courseDays > 1 ? `, for ${medicine.courseDays} days` : ''}</Text>}
    {medicine && <Text tone="danger">{[medicine.milkUntil && `Milk or eggs: not until ${showDay(medicine.milkUntil)}`, medicine.meatUntil && `Meat: not until ${showDay(medicine.meatUntil)}`].filter(Boolean).join(' · ') || 'No waiting period'}</Text>}
    <Text size="caption" tone="muted">{showTime(madeAt)}</Text>
  </Box>
)
