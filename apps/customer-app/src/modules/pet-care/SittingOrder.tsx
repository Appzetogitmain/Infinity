import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { NO_VISITORS, accessNames, sittingSchema } from '@shared/contracts/pet-care/sitting'
import type { SittingClaim, SittingDto } from '@shared/contracts/pet-care/sitting'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Rating } from './SittingAsk'
import { AccessSheet, ClaimSheet, SendSheet, claimWords, countWords, namesOf, sittingSteps, sittingWords, visitTime, visitWords } from './SittingParts'
import { showTime, stayStep } from './model'
import { Body, Btn, CancelSheet, Check, Failed, Field, Header, Line, Loading, Photo, Photos, SectionHead, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet } from './sheets'
import { whyOf } from './why'

const inWords = (at: string) => showTime(at).replace(/^T/, 't')
const call = (phone: string) => void Linking.openURL(`tel:+91${phone}`).catch(() => undefined)
const reasons = ['My plans changed', 'I am back earlier', 'I found someone else', 'I am not happy with the care', 'No other sitter was found', 'Another reason'] as const
type OpenSheet = 'pay' | 'cancel' | 'end' | 'review' | 'problem' | 'claim' | 'access' | { refuse: string }

/** One sitting: the answer, the visits with their updates, another sitter, the key, and the end. */
export function Sitting({ id, user, onBack, onChanged, onAgain }: { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onAgain: () => void }) {
  const path = `/pet-care/sittings/${id}`
  const load = useCallback(() => api(path, sittingSchema), [path])
  const { data: sitting, error, reload } = useLoad(load, 15_000)
  const [sheet, setSheet] = useState<OpenSheet>()
  const [isKeyBack, setKeyBack] = useState(false)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  const act = async (name: string, at: string, body: object = {}) => {
    setBusy(name)
    setProblem('')
    try {
      await api(`${path}/${at}`, sittingSchema, { body, method: 'POST' })
      await refresh()
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy('')
  }
  if (!sitting) return <><Header onBack={onBack} title="Pet sitting" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, sitter, replacement, stopped, access } = sitting
  const step = stayStep(status)
  const names = namesOf(sitting)
  const isOpen = ['confirmed', 'checked_in', 'in_care', 'emergency'].includes(status)
  const atDoor = isOpen ? sitting.visits.filter((visit) => visit.state === 'planned' && visit.isArrivalAsked && !visit.isArrivalConfirmed) : []
  const hasReports = ['checked_in', 'in_care', 'emergency', 'ready_for_pickup', 'completed'].includes(status)
  const people = [...new Map(sitting.visits.filter((visit) => visit.checkedInAt).map((visit) => [visit.sitter.id, visit.sitter])).values()]
  const claim = (one: SittingClaim) => (
    <Claim busy={busy} claim={one} key={one.id} onNo={() => setSheet({ refuse: one.id })} onYes={() => void act(one.id, `claims/${one.id}/answer`, { agree: true })} />
  )
  return (
    <>
      <Header onBack={onBack} title={`Sitting for ${names}`} />
      <Body>
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{countWords(sitting.visits.length, sitting.kind)}, from {inWords(sitting.startsAt)}</Words>
            <StatusPill label={sittingWords[status].label} tone={sittingWords[status].tone} />
          </View>
          <Words>{sitting.service.name}{sitting.service.minutes ? ` · ${sitting.service.minutes} minutes each` : ''}</Words>
          {sitting.replyBy && <Words>{sitter.name} answers before {inWords(sitting.replyBy)}. If not, it ends by itself and costs nothing.</Words>}
          {sitting.payBy && <Words>Pay before {inWords(sitting.payBy)}. You can call {sitter.name} or meet first.</Words>}
          {sitting.cancelReason !== '' && <Words>{sitting.cancelReason}</Words>}
          {step >= 0 ? <Timeline names={sittingSteps} step={step} /> : (
            <>
              <Btn label="Look for another sitter" onPress={onAgain} />
              <Words>Look for boarding too: there your pet stays at a checked place.</Words>
            </>
          )}
        </View>
        {status === 'emergency' && (
          <View style={styles.danger}>
            <Words style={text.strong}>There is an emergency</Words>
            <Words>{sitter.name} takes care of {names} and will call you. Please call them now if you can.</Words>
            <Btn icon={icons.phone} label={`Call ${sitter.name}`} onPress={() => call(sitter.phone)} tone="danger" />
          </View>
        )}
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {atDoor.map((visit) => (
          <View key={visit.id} style={styles.asks}>
            <Words style={text.strong}>Is {visit.sitter.name} at your door?</Words>
            <Words>Their phone finds no location. Say yes only when you see them or spoke to them there.</Words>
            <Btn busy={busy === visit.id} label="Yes, they are there" onPress={() => void act(visit.id, `visits/${visit.id}/arrived`)} />
          </View>
        ))}
        {stopped && isOpen && (
          <View style={styles.danger}>
            <Words style={text.strong}>{sitter.name} cannot come any more</Words>
            <Words>{stopped.reason}</Words>
            {!replacement || !['asked', 'agreed'].includes(replacement.status) ? (
              <Words>
                {replacement ? `${replacement.sitter.name} will not come. ` : ''}{sitter.name} and our team look for another checked sitter.{' '}
                {sitting.canCancel || sitting.canEnd ? `If you do not want to wait, end it here. ${rupees(sitting.cancelRefundPaise)} goes back to your wallet, and you can look for boarding.` : ''}
              </Words>
            ) : null}
          </View>
        )}
        {replacement?.status === 'asked' && <View style={box.card}><Words style={text.strong}>{replacement.sitter.name} was asked to come instead</Words><Words>We show you who it is once they agree. You decide.</Words></View>}
        {replacement?.status === 'agreed' && (
          <View style={styles.asks}>
            <Words style={text.strong}>Is {replacement.sitter.name} all right for you?</Words>
            <View style={styles.person}>
              <Photo icon={icons.paw} style={styles.photo} uri={replacement.sitter.image} />
              <View style={box.fill}><Rating {...replacement.sitter} /><Words>{replacement.sitter.area || replacement.sitter.city}</Words></View>
            </View>
            {replacement.sitter.about !== '' && <Words>{replacement.sitter.about}</Words>}
            <Words>They would do {replacement.visits === 1 ? 'the last one' : `the other ${countWords(replacement.visits, sitting.kind)}`} at the same price. Our team has seen their police check. Only with your yes do they get your address and the way in. Please answer before {inWords(replacement.endsAt)}.</Words>
            {replacement.sitter.phone !== '' && <Btn icon={icons.phone} label={`Call ${replacement.sitter.name}`} onPress={() => call(replacement.sitter.phone)} tone="plain" />}
            <View style={box.row}>
              <View style={box.fill}><Btn disabled={busy !== ''} label="No" onPress={() => void act('no', `replacements/${replacement.id}`, { approve: false })} tone="plain" /></View>
              <View style={box.fill}><Btn busy={busy === 'yes'} disabled={busy !== ''} label="Yes" onPress={() => void act('yes', `replacements/${replacement.id}`, { approve: true })} /></View>
            </View>
          </View>
        )}
        {sitting.startCode && (
          <View style={styles.code}>
            <Words>Tell this to {sitter.name} at the first visit, when they are at your home</Words>
            <Words style={styles.digits}>{sitting.startCode}</Words>
          </View>
        )}
        {status === 'ready_for_pickup' && (
          <View style={styles.asks}>
            <Words style={text.strong}>Is everything fine at home?</Words>
            <Words>{sitting.isKeyOut ? 'It ends only when your key is back.' : 'Without an answer it ends by itself after 2 days.'}</Words>
            {sitting.isKeyOut && <Check label="My key is back" on={isKeyBack} onChange={setKeyBack} />}
            <Btn busy={busy === 'fine'} disabled={sitting.isKeyOut && !isKeyBack} label="Yes, all is well" onPress={() => void act('fine', 'confirm', { isKeyBack })} />
            <TextLink label="Something broke or is missing" onPress={() => setSheet('claim')} tint={k.danger} />
          </View>
        )}
        <Keys busy={busy} onConfirm={(keyId, keyStep) => void act(`${keyId}${keyStep}`, 'key', { keyId, step: keyStep })} sitting={sitting} />
        {sitting.claims.map(claim)}

        <SectionHead title={hasReports ? 'How it is going' : 'When the sitter comes'} />
        {sitting.visits.map((visit) => (
          <View key={visit.id} style={box.card}>
            <View style={box.between}>
              <Words style={[text.strong, box.fill]}>{visitTime(visit)}</Words>
              <StatusPill {...(visit.isLate ? { label: 'Late', tone: 'off' as const } : visitWords[visit.state])} />
            </View>
            {people.length > 1 && <Words>{visit.sitter.name}</Words>}
            {visit.checkedInAt && <Words>Came {inWords(visit.checkedInAt)}{visit.finishedAt ? `, left ${inWords(visit.finishedAt)}` : ''}</Words>}
            {visit.isLate && <Words>Nobody has checked in yet. Our team knows. Please call {visit.sitter.name}.</Words>}
            {visit.noEntry && <Words style={text.error}>The sitter could not get in: {visit.noEntry.note}</Words>}
            {(visit.state === 'done' || visit.state === 'going_on') && visit.tasks.map((task) => <Words key={task.name}>{task.isDone ? `Done: ${task.name}` : task.reason ? `Not done: ${task.name}. ${task.reason}` : `To do: ${task.name}`}</Words>)}
            {visit.note !== '' && <Words>{visit.note}</Words>}
            <Photos photos={visit.photos} />
          </View>
        ))}
        {sitting.report !== '' && <View style={box.card}><Words style={text.strong}>What {sitter.name} says at the end</Words><Words>{sitting.report}</Words></View>}
        {isOpen && <Words style={text.small}>Would your dog like a longer walk too? Book one under Walks on the first page of Pet Care.</Words>}

        <View style={box.card}>
          <Words style={text.strong}>{sitter.name}</Words>
          <Words>{[sitter.area, sitter.city].filter(Boolean).join(', ')}</Words>
          <Rating {...sitter} />
          {sitter.phone !== '' && <Btn icon={icons.phone} label="Call" onPress={() => call(sitter.phone)} tone="plain" />}
        </View>
        <View style={box.card}>
          <Words style={text.strong}>What you agreed</Words>
          <Words>Day: {sitting.routine}</Words>
          <Words>Food: {sitting.food}</Words>
          {sitting.medicine !== '' && <Words>Medicine: {sitting.medicine}</Words>}
          <Words>Rooms: {sitting.rooms}</Words>
          {sitting.houseRules !== '' && <Words>House rules: {sitting.houseRules}</Words>}
          <Words>{NO_VISITORS}</Words>
          {sitting.backup && <Words>If you cannot be reached: {sitting.backup.name}, {sitting.backup.phone}</Words>}
          {sitting.emergency && <Words>Vet: {sitting.emergency.vetName}, up to {rupees(sitting.emergency.limitPaise)} without asking</Words>}
        </View>
        <View style={box.card}>
          <Words style={text.strong}>Way in: {accessNames[access.method]}</Words>
          <Words>Your sitter can open it from {access.minutesBefore} minutes before each visit until its end.</Words>
          {sitting.accessLog.map((look) => <Words key={look.at} style={text.small}>Opened by {look.sitter}, {inWords(look.at)}</Words>)}
          {(isOpen || status === 'requested' || status === 'accepted') && <TextLink label="Change the way in" onPress={() => setSheet('access')} />}
        </View>
        <View style={box.card}>
          <Line name={`${countWords(sitting.visits.length, sitting.kind)} at ${rupees(sitting.visitPaise)}`} value={rupees(sitting.visitPaise * sitting.visits.length)} />
          <MoneyLines money={{ ...sitting, duePaise: sitting.canPayOnline ? sitting.duePaise : 0, paidCashPaise: 0 }} />
          {sitting.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(sitting.duePaise)}`} onPress={() => setSheet('pay')} />}
        </View>
        {status === 'completed' && (sitting.review ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={sitting.review.rating} />{sitting.review.comment !== '' && <Words>{sitting.review.comment}</Words>}</View> : <Btn icon={icons.star} label="Rate this sitting" onPress={() => setSheet('review')} />)}
        {(sitting.canCancel || sitting.canEnd) && <CancelNote paidPaise={sitting.paidOnlinePaise} refundPaise={sitting.cancelRefundPaise} />}
        {sitting.canCancel && <Btn label="Cancel this sitting" onPress={() => setSheet('cancel')} tone="danger" />}
        {sitting.canEnd && <Btn label="End it now" onPress={() => setSheet('end')} tone="danger" />}
        {sitting.canClaim && status !== 'ready_for_pickup' && <View style={styles.center}><TextLink label="Something broke or is missing" onPress={() => setSheet('claim')} /></View>}
        {status !== 'requested' && status !== 'declined' && <View style={styles.center}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={sitting.duePaise} isOnlineOnly onClose={close} onDone={refresh} orderId={id} user={user} />}
      {(sheet === 'cancel' || sheet === 'end') && (
        <CancelSheet label={sheet === 'end' ? 'End it now' : 'Cancel sitting'} onCancel={async (reason) => {
          await api(`${path}/${sheet}`, sittingSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={reasons} />
      )}
      {sheet === 'review' && <ReviewSheet name={sitter.name} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
      {sheet === 'claim' && <ClaimSheet onClose={close} onDone={refresh} path={path} sitters={people} user={user} />}
      {sheet === 'access' && <AccessSheet method={access.method} onClose={close} onDone={refresh} path={path} />}
      {typeof sheet === 'object' && <RefuseSheet onClose={close} onSend={(answer) => api(`${path}/claims/${sheet.refuse}/answer`, sittingSchema, { body: { agree: false, answer }, method: 'POST' }).then(refresh)} />}
    </>
  )
}

function RefuseSheet({ onClose, onSend }: { onClose: () => void; onSend: (answer: string) => Promise<unknown> }) {
  const [answer, setAnswer] = useState('')
  return (
    <SendSheet label="Send" onClose={onClose} onSend={() => onSend(answer)} ready={answer.trim().length >= 3} title="Why do you not agree?">
      <Field label="Your answer" maxLength={500} multiline onChangeText={setAnswer} value={answer} />
      <Words style={text.small}>The sitter and our team read it.</Words>
    </SendSheet>
  )
}

function Claim({ claim, busy, onYes, onNo }: { claim: SittingClaim; busy: string; onYes: () => void; onNo: () => void }) {
  const isAsked = claim.status === 'open' && claim.by === 'partner'
  const isVet = claim.kind === 'vet'
  return (
    <View style={isAsked ? styles.asks : box.card}>
      <Words style={text.strong}>{isVet ? 'Vet bill' : 'Something broke'}{claim.by === 'partner' ? `, from ${claim.sitter.name}` : ', from you'}</Words>
      <Words>{claim.note}</Words>
      <Photos photos={claim.photos} />
      <Line name="Amount" strong value={rupees(claim.amountPaise)} />
      {isAsked && (
        <>
          <Words>{isVet ? 'This is more than you allowed without asking. With your yes it goes on your bill.' : 'Is this what happened? Our team then decides what you get back.'}</Words>
          <View style={box.row}>
            <View style={box.fill}><Btn disabled={busy !== ''} label="No" onPress={onNo} tone="plain" /></View>
            <View style={box.fill}><Btn busy={busy === claim.id} disabled={busy !== ''} label="Yes" onPress={onYes} /></View>
          </View>
        </>
      )}
      {!isAsked && <Words>{claimWords[claim.status]}{claim.settledPaise > 0 ? `: ${rupees(claim.settledPaise)} went back to your wallet` : ''}</Words>}
      {claim.answer !== '' && <Words>Answer: {claim.answer}</Words>}
      {claim.settledNote !== '' && <Words>{claim.settledNote}</Words>}
    </View>
  )
}

function Keys({ sitting, busy, onConfirm }: { sitting: SittingDto; busy: string; onConfirm: (keyId: string, step: 'received' | 'returned') => void }) {
  return sitting.keys.map((key) => {
    const ask = key.returnedAt && !key.returnConfirmedAt ? ('returned' as const) : !key.receivedConfirmedAt && !key.returnConfirmedAt ? ('received' as const) : undefined
    return (
      <View key={key.id} style={ask ? styles.asks : box.card}>
        <Words style={text.strong}>Your key</Words>
        <Words>{key.sitter.name} got it {inWords(key.receivedAt)}{key.receivedConfirmedAt ? ', you confirmed it' : ''}.</Words>
        {key.returnedAt && <Words>Given back {inWords(key.returnedAt)}{key.returnConfirmedAt ? ', you confirmed it' : ''}.</Words>}
        {ask && <Btn busy={busy === `${key.id}${ask}`} disabled={busy !== ''} label={ask === 'returned' ? 'Yes, I have it back' : 'Yes, I gave the key'} onPress={() => onConfirm(key.id, ask)} />}
      </View>
    )
  })
}

const card = { borderRadius: 16, borderWidth: 1, gap: 8, padding: 14 } as const
const styles = StyleSheet.create({
  asks: { ...card, borderColor: k.accent },
  danger: { ...card, backgroundColor: k.dangerTint, borderColor: k.danger },
  code: { ...card, alignItems: 'center', backgroundColor: k.tint, borderColor: k.ring },
  digits: { color: k.dark, fontSize: 34, fontWeight: '800', letterSpacing: 8 },
  person: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  photo: { borderRadius: 14, height: 64, width: 64 },
  center: { alignItems: 'center' },
})
