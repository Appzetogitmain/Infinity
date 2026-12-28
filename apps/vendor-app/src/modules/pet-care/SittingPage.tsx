import { useCallback, useState } from 'react'
import { Linking } from 'react-native'
import { NO_VISITORS, accessNames, accessSecretSchema, sittingSchema } from '@shared/contracts/pet-care/sitting'
import type { AccessSecret, SittingClaim, SittingDto, SittingState, SittingVisit } from '@shared/contracts/pet-care/sitting'
import { KeyRound, Phone, Plus, Siren, TriangleAlert } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Failed, Fill, Heading, Link, Loading, Page, Row, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { ArriveSheet, ClaimSheet, FinishSheet, ReplaceSheet } from './SittingSheets'
import { rupees, showClock, showTime, stayTone, stayWords, timeLeft } from './model'
import { Check, Customer, Line, PetLine, Photos, ProblemSheet, WordsSheet } from './parts'
import { whyOf } from './why'

const MINUTE = 60_000
/** From this long before a visit the server lets the sitter check in. */
const EARLY = 60 * MINUTE
export const sittingLabel = (status: SittingState) => ({ ...stayWords, checked_in: 'You are there', ready_for_pickup: 'Owner checks' })[status]
const units = { visit: 'visit', day: 'day', overnight: 'night' }
export const countWords = (count: number, kind: SittingDto['kind']) => `${count} ${units[kind]}${count === 1 ? '' : 's'}`
export const visitTime = ({ from, to }: { from: string; to: string }) => {
  const [first, last] = [showTime(from), showTime(to)]
  return `${first} to ${first.split(',')[0] === last.split(',')[0] ? showClock(to) : last}`
}
const visitWords: Record<SittingVisit['state'], string> = { planned: 'Planned', going_on: 'Now', done: 'Done', missed: 'Missed', kept: 'Cancelled late, paid', off: 'Cancelled' }
const visitTone = (state: SittingVisit['state']) => (state === 'done' || state === 'kept' ? 'success' : state === 'missed' ? 'danger' : state === 'off' ? 'neutral' : 'info')
const claimWords: Record<SittingClaim['status'], string> = { open: 'Waits for an answer', agreed: 'Agreed', refused: 'Not agreed', paid: 'Paid by the owner', settled: 'Settled by our team', closed: 'Closed by our team' }

type Open = 'decline' | 'cancel' | 'emergency' | 'ready' | 'claim' | 'replace' | 'problem' | { arrive: string } | { finish: string } | { noEntry: string } | { refuse: string }

/** One sitting, with only the steps that can be taken now. */
export function SittingPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/sittings/${id}`
  const load = useCallback(() => api(at, sittingSchema), [at])
  const { data: sitting, error, reload } = useLoad(load, 15_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  /** Does one step. Throws when the server refuses, so a sheet can show why. */
  const act = async (step: string, body: object = {}, method: 'POST' | 'PUT' = 'POST') => {
    try {
      await api(`${at}/${step}`, sittingSchema, { body, method })
    } finally {
      // Also after a refusal: "no location" asks the owner, and then the page has to show it.
      await Promise.all([reload(), onChanged()])
    }
  }
  const tap = (step: string, body?: object, method?: 'POST' | 'PUT') => void run(() => act(step, body, method).catch((e: unknown) => say(whyOf(e))))
  const call = (phone: string) => void Linking.openURL(`tel:+91${phone}`).catch(() => say('This phone cannot open it.'))

  if (!sitting) return <Page onBack={onBack} title="Sitting">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status, isMine, emergency, backup, replacement } = sitting
  const isOpen = isMine && ['confirmed', 'checked_in', 'in_care', 'emergency'].includes(status)
  const isCaring = isMine && ['checked_in', 'in_care', 'emergency'].includes(status)
  const isLeft = sitting.visits.some((visit) => visit.state === 'going_on' || (visit.state === 'planned' && Date.parse(visit.to) > now))
  const names = sitting.pets.map(({ name }) => name).join(' and ')
  const key = sitting.keys.find(({ returnConfirmedAt }) => !returnConfirmedAt)
  const visitOf = (visitId: string) => sitting.visits.find((visit) => visit.id === visitId)
  const isAsking = replacement && ['asked', 'agreed'].includes(replacement.status)

  const sheet = () => {
    if (!open) return undefined
    if (typeof open === 'object') {
      if ('arrive' in open) return <ArriveSheet needsCode={sitting.needsCode} onClose={close} onSend={(body) => act(`visits/${open.arrive}/check-in`, body)} />
      if ('noEntry' in open) return <WordsSheet about="Call the owner and the backup contact. Our team sees this at once and helps." button="Send" danger label="What is wrong?" onClose={close} onSend={(note) => act(`visits/${open.noEntry}/no-entry`, { note })} title="You cannot get in" />
      if ('refuse' in open) return <WordsSheet about="The owner and our team read it." button="Send" label="Your answer" onClose={close} onSend={(answer) => act(`claims/${open.refuse}/answer`, { agree: false, answer })} title="Why do you not agree?" />
      const visit = visitOf(open.finish)
      return visit && <FinishSheet onClose={close} onSend={(body) => act(`visits/${visit.id}/finish`, body)} onTasks={(tasks) => act(`visits/${visit.id}/tasks`, { tasks }, 'PUT')} visit={visit} />
    }
    switch (open) {
      case 'decline': return <WordsSheet about="The owner reads this." button="Decline" danger label="Why?" onClose={close} onSend={(reason) => act('decline', { reason })} title="Decline this sitting" />
      case 'cancel': return <WordsSheet about="The owner gets everything back and has to find someone else. Cancelling counts on your record. If you are ill, ask another sitter instead." button="Cancel sitting" danger label="Why?" onClose={close} onSend={(reason) => act('cancel', { reason })} title="Cancel this sitting" />
      case 'emergency': return <WordsSheet about="Call the vet and the owner. Our team sees this at once." button="Report it" danger label="What happened?" onClose={close} onSend={(note) => act('emergency', { note })} title="Emergency" />
      case 'ready': return <WordsSheet about="The owner checks the home and the key, and then you are paid." button="Send" label="How was it, and how did you leave the home?" onClose={close} onSend={(note) => act('ready', { note })} title="The last visit is over" />
      case 'claim': return <ClaimSheet limitPaise={emergency?.limitPaise ?? 0} onClose={close} onSend={(body) => act('claims', body)} />
      case 'replace': return <ReplaceSheet at={at} onClose={close} onSend={(body) => act('replacements', body)} onStop={(reason) => act('stop', { reason })} sitting={sitting} />
      case 'problem': return <ProblemSheet onClose={close} onSent={close} orderId={id} path={path} />
    }
  }
  return (
    <Page onBack={onBack} onRefresh={reload} overlay={sheet()} title={`Sitting for ${names}`}>
      <Box alert={status === 'requested' || status === 'emergency'}>
        <Row>
          <Fill><Strong>{countWords(sitting.visits.length, sitting.kind)}, from {showTime(sitting.startsAt)}</Strong></Fill>
          <Tag label={isMine ? sittingLabel(status) : 'Handed over'} tone={isMine ? stayTone(status) : 'neutral'} />
        </Row>
        <Text tone="muted">{sitting.service.name} · {sitting.area}, {sitting.distanceKm} km from you</Text>
        <Line name="You get, after commission" strong value={rupees(sitting.earnPaise)} />
        {!isMine && <Text>Another sitter has taken over. Your visits are paid when the sitting is over.</Text>}
        {sitting.replyBy && <Text tone="danger">{timeLeft(sitting.replyBy, now)} to answer. After that it is declined by itself.</Text>}
        {sitting.payBy && <Text>The owner has until {showTime(sitting.payBy)} to pay. You can call or meet them before. You see the address once it is paid.</Text>}
        {sitting.cancelReason ? <Text tone="muted">{sitting.cancelReason}</Text> : null}
        {status === 'requested' && (
          <>
            <Button busy={busy} label="Accept" onPress={() => tap('accept')} />
            <Button label="Decline" onPress={() => setOpen('decline')} tone="danger" />
          </>
        )}
        {status === 'emergency' && isMine && <Button busy={busy} label="The emergency is over" onPress={() => tap('emergency-over')} tone="soft" />}
        {isCaring && !isLeft && <Button label="Close the sitting" onPress={() => setOpen('ready')} />}
        {status === 'ready_for_pickup' && isMine && <Text>{sitting.isKeyOut ? 'It ends when the owner has the key back.' : 'The owner checks the home. Without an answer it ends by itself after 2 days.'}</Text>}
      </Box>

      {sitting.stopped && (
        <Box alert>
          <Strong>{isAsking ? `${replacement.sitter.name} was asked to take over` : 'The owner knows that you cannot go on'}</Strong>
          <Text>{replacement?.status === 'agreed' ? 'They agreed. Now the owner has to say yes.' : replacement?.status === 'asked' ? 'They have not answered yet.' : replacement ? `${replacement.sitter.name} will not come. Please ask someone else.` : 'Please ask another sitter.'}</Text>
        </Box>
      )}

      {(sitting.access.method === 'key' || sitting.keys.length > 0) && (isOpen || key || sitting.keys.length > 0) && (
        <Box alert={key !== undefined && (!isMine || !isOpen)}>
          <Strong>Key of the home</Strong>
          {sitting.keys.map((one) => (
            <Text key={one.id}>
              You got it {showTime(one.receivedAt)}{one.receivedConfirmedAt ? ', the owner confirmed it' : ''}.{one.returnedAt ? ` Given back ${showTime(one.returnedAt)}${one.returnConfirmedAt ? ', the owner confirmed it' : ', the owner has to confirm it'}.` : ''}
            </Text>
          ))}
          {isOpen && !key && <Button busy={busy} icon={KeyRound} label="I have the key now" onPress={() => tap('key', { step: 'received' })} tone="soft" />}
          {key && !key.returnedAt && <Button busy={busy} icon={KeyRound} label="I gave the key back" onPress={() => tap('key', { step: 'returned' })} tone="soft" />}
        </Box>
      )}

      <Heading>{sitting.kind === 'visit' ? 'Visits' : sitting.kind === 'day' ? 'Days' : 'Nights'}</Heading>
      {sitting.visits.map((visit) => (
        <VisitBox at={at} busy={busy} isOpen={isOpen} key={visit.id} now={now} onOpen={setOpen} onTasks={(tasks) => tap(`visits/${visit.id}/tasks`, { tasks }, 'PUT')} sitting={sitting} visit={visit} />
      ))}

      <Heading>What to know</Heading>
      <Box>
        {sitting.pets.map((pet) => <PetLine key={pet.id} pet={pet} />)}
        {sitting.routine ? <><Strong>Day</Strong><Text>{sitting.routine}</Text></> : null}
        {sitting.food ? <><Strong>Food</Strong><Text>{sitting.food}</Text></> : null}
        {sitting.medicine ? <><Strong>Medicine</Strong><Text>{sitting.medicine}</Text></> : null}
        <Strong>To do at each visit</Strong>
        <Text>{sitting.tasks.join(', ')}</Text>
      </Box>
      <Box>
        <Strong>In the home</Strong>
        {sitting.rooms ? <Text>Use only: {sitting.rooms}</Text> : null}
        <Text>{NO_VISITORS}</Text>
        {sitting.houseRules ? <Text>{sitting.houseRules}</Text> : null}
        <Text>Way in: {accessNames[sitting.access.method]}</Text>
      </Box>
      {isMine && (sitting.customer.phone !== '' || status === 'requested') && <Customer address={sitting.address} customer={sitting.customer} />}
      {backup && <Box><Strong>{backup.name}</Strong><Button icon={Phone} label={`Call the backup contact, ${backup.phone}`} onPress={() => call(backup.phone)} tone="soft" /></Box>}
      {emergency && (
        <Box alert={status === 'emergency'}>
          <Strong>In an emergency</Strong>
          <Text>{emergency.vetName}</Text>
          <Button icon={Phone} label={`Call the vet, ${emergency.vetPhone}`} onPress={() => call(emergency.vetPhone)} tone="soft" />
          <Text size="caption" tone="muted">You may pay the vet up to {rupees(emergency.limitPaise)} without asking. Add the bill here and you get it back.</Text>
          {isCaring && status !== 'emergency' && <Button icon={Siren} label="Report an emergency" onPress={() => setOpen('emergency')} tone="danger" />}
        </Box>
      )}

      {sitting.claims.length > 0 && <Heading>Vet bills and damage</Heading>}
      {sitting.claims.map((claim) => (
        <Box alert={claim.status === 'open' && claim.by === 'customer'} key={claim.id}>
          <Line name={`${claim.kind === 'vet' ? 'Vet bill' : 'Something broke'}, from ${claim.by === 'customer' ? 'the owner' : 'you'}`} value={rupees(claim.amountPaise)} />
          <Text>{claim.note}</Text>
          <Photos photos={claim.photos} />
          <Text tone="muted">{claimWords[claim.status]}{claim.settledPaise > 0 ? `: ${rupees(claim.settledPaise)} went back to the owner` : ''}</Text>
          {claim.answer ? <Text>Answer: {claim.answer}</Text> : null}
          {claim.settledNote ? <Text>{claim.settledNote}</Text> : null}
          {claim.status === 'open' && claim.by === 'customer' && (
            <>
              <Button busy={busy} label="Yes, that is right" onPress={() => tap(`claims/${claim.id}/answer`, { agree: true })} />
              <Button label="No" onPress={() => setOpen({ refuse: claim.id })} tone="soft" />
            </>
          )}
        </Box>
      ))}
      {isMine && (isCaring || status === 'ready_for_pickup') && <Button icon={Plus} label="Add a vet bill or damage" onPress={() => setOpen('claim')} tone="soft" />}
      {sitting.report ? <Box><Strong>Your words at the end</Strong><Text>{sitting.report}</Text></Box> : null}
      {sitting.review && isMine && <Box><Strong>{sitting.review.rating} of 5 stars</Strong>{sitting.review.comment ? <Text>{sitting.review.comment}</Text> : null}</Box>}
      {isOpen && isLeft && <Button label={isAsking ? 'Ask another sitter instead' : 'I cannot go on'} onPress={() => setOpen('replace')} tone="soft" />}
      {isMine && ['accepted', 'confirmed'].includes(status) && <Link danger label="Cancel this sitting" onPress={() => setOpen('cancel')} />}
      {isMine && !['requested', 'declined', 'cancelled'].includes(status) && <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="danger" />}
    </Page>
  )
}

function VisitBox({ at, visit, sitting, isOpen, busy, now, onOpen, onTasks }: {
  at: string; visit: SittingVisit; sitting: SittingDto; isOpen: boolean; busy: boolean; now: number; onOpen: (open: Open) => void; onTasks: (tasks: { isDone: boolean; reason: string }[]) => void
}) {
  const isNear = isOpen && now >= Date.parse(visit.from) - EARLY && now < Date.parse(visit.to)
  const canArrive = isNear && visit.state === 'planned'
  const isHere = isOpen && visit.state === 'going_on'
  const isLocked = sitting.access.hasSecret && (canArrive || isHere)
  return (
    <Box alert={visit.isLate || isHere}>
      <Row>
        <Fill><Strong>{visitTime(visit)}</Strong></Fill>
        <Tag label={visit.isLate ? 'You are late' : visitWords[visit.state]} tone={visit.isLate ? 'danger' : visitTone(visit.state)} />
      </Row>
      {sitting.isMine && visit.sitter.id !== sitting.sitter.id && <Text size="caption" tone="muted">Done by {visit.sitter.name}</Text>}
      {visit.checkedInAt && <Text size="caption" tone="muted">From {showTime(visit.checkedInAt)}{visit.finishedAt ? ` to ${showTime(visit.finishedAt)}` : ''}</Text>}
      {isLocked && <Access at={at} minutesBefore={sitting.access.minutesBefore} now={now} visit={visit} />}
      {canArrive && visit.isArrivalAsked && <Text tone={visit.isArrivalConfirmed ? 'body' : 'danger'}>{visit.isArrivalConfirmed ? 'The owner confirmed that you are there. You can start.' : 'The owner is asked in their app whether you are there. Call them too.'}</Text>}
      {canArrive && <Button label="I am at the door" onPress={() => onOpen({ arrive: visit.id })} />}
      {visit.noEntry && <Text tone="danger">You could not get in: {visit.noEntry.note}</Text>}
      {canArrive && !visit.noEntry && <Link danger label="I cannot get in" onPress={() => onOpen({ noEntry: visit.id })} />}
      {isHere && visit.tasks.map((task, i) => (
        <Check key={task.name} label={task.name} onChange={(isDone) => onTasks(visit.tasks.map((one, n) => ({ isDone: n === i ? isDone : one.isDone, reason: one.reason })))} value={task.isDone} />
      ))}
      {isHere && <Button busy={busy} label="End the visit" onPress={() => onOpen({ finish: visit.id })} />}
      {visit.state === 'done' && visit.tasks.filter(({ isDone }) => !isDone).map(({ name, reason }) => <Text key={name} size="caption" tone="muted">Not done: {name}. {reason}</Text>)}
      {visit.note ? <Text>{visit.note}</Text> : null}
      <Photos photos={visit.photos} />
    </Box>
  )
}

/** The way in is asked for each time, is never kept, and is gone when the visit ends. */
function Access({ at, visit, minutesBefore, now }: { at: string; visit: SittingVisit; minutesBefore: number; now: number }) {
  const [shown, setShown] = useState<AccessSecret>()
  const [busy, run] = useBusy()
  const say = useSay()
  const opensAt = Date.parse(visit.from) - minutesBefore * MINUTE
  if (now < opensAt) return <Text size="caption" tone="muted">You can open the way in from {showClock(new Date(opensAt).toISOString())}.</Text>
  if (shown && now < Date.parse(shown.until)) {
    return (
      <>
        <Strong>{accessNames[shown.method]}: {shown.secret}</Strong>
        <Link label="Hide it" onPress={() => setShown(undefined)} />
      </>
    )
  }
  const look = () => run(async () => {
    try {
      setShown(await api(`${at}/visits/${visit.id}/access`, accessSecretSchema, { body: {}, method: 'POST' }))
    } catch (e) {
      say(whyOf(e))
    }
  })
  return (
    <>
      <Button busy={busy} icon={KeyRound} label="Show the way in" onPress={() => void look()} tone="soft" />
      <Text size="caption" tone="muted">The owner sees each time you open it. Never pass it on.</Text>
    </>
  )
}
