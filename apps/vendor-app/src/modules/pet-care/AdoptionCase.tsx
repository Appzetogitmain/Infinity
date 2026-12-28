import { useCallback, useState } from 'react'
import { MAX_QUESTIONS, applicationSchema, approveApplicationSchema, askQuestionSchema, handOverSchema, planMeetingSchema, planReturnSchema, rejectApplicationSchema } from '@shared/contracts/pet-care/adoption'
import type { ApplicationDto } from '@shared/contracts/pet-care/adoption'
import { CalendarDays, MessageCircle } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { animalLine, applicationWords, homeLine, wrongIn } from './AdoptionParts'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { addDays, dayInForm, maskClock, maskDate, showDay, showTime, timeLeft, toDay, today } from './model'
import { Customer, Line, Photos, WordsSheet } from './parts'
import { whyOf } from './why'

type Open = { name: 'question' | 'meeting' | 'approve' | 'reject' | 'handOver' | 'returnDay' | 'returned' | 'agreement' } | { name: 'followUp'; id: string }

/** One application, with only the steps that can be taken now. */
export function ApplicationPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/adoption/applications/${id}`
  const load = useCallback(() => api(at, applicationSchema), [at])
  const { data, error, reload } = useLoad(load, 12_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const act = async (step: string, body: object = {}) => {
    await api(`${at}/${step}`, applicationSchema, { body, method: 'POST' })
    await Promise.all([reload(), onChanged()])
  }
  if (!data) return <Page onBack={onBack} title="Application">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>

  const { status, animal, applicant, home, meeting, agreement, comeback, questions } = data
  const [label, tone] = applicationWords[status]
  const isChecking = status === 'screening' || status === 'meeting'
  const send = (step: string) => (body: object) => act(step, body)
  const show = (name: Exclude<Open['name'], 'followUp'>) => () => setOpen({ name })
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open?.name === 'question' ? <WordsSheet about="The applicant answers in the app." button="Ask" label="Your question" onClose={close} onSend={(question) => act('questions', askQuestionSchema.parse({ question }))} title="Ask something" />
        : open?.name === 'meeting' ? <MeetingSheet application={data} onClose={close} onSend={send('meeting')} />
        : open?.name === 'approve' ? <ApproveSheet animal={animal.name} name={applicant.fullName} onClose={close} onSend={send('approve')} />
        : open?.name === 'reject' ? <RejectSheet name={applicant.fullName} onClose={close} onSend={send('reject')} />
        : open?.name === 'handOver' ? <HandOverSheet animal={animal.name} onClose={close} onSend={send('hand-over')} />
        : open?.name === 'returnDay' ? <ReturnDaySheet animal={animal.name} onClose={close} onSend={send('return-day')} />
        : open?.name === 'returned' ? <ReturnedSheet animal={animal.name} onClose={close} onSend={send('returned')} />
        : open?.name === 'followUp' ? <WordsSheet about="The new family reads it." button="Send" label="Your answer" onClose={close} onSend={(answer) => act(`follow-ups/${open.id}`, { answer })} title={`News of ${animal.name}`} />
        : open?.name === 'agreement' && agreement ? <Sheet onClose={close} title="Adoption agreement"><Text>{agreement.text}</Text></Sheet>
        : undefined
      }
      title={applicant.fullName}
    >
      <Box alert={status === 'submitted' || (comeback !== null && !comeback.returnedAt)}>
        <Row><Fill><Strong>For {animal.name}</Strong></Fill><Tag label={comeback ? (comeback.returnedAt ? 'Came back' : 'Comes back') : label} tone={comeback ? 'warning' : tone} /></Row>
        <Text size="caption" tone="muted">{animalLine(animal)}</Text>
        {data.endReason ? <Text>{data.endReason}</Text> : null}
        {status === 'submitted' && (
          <>
            <Text tone="danger">{data.isAnswerLate ? 'Your answer is late. Our team has been told.' : `${timeLeft(data.answerBy, now)} for your first answer.`}</Text>
            <Text>Say that you look at it. Then you both see the phone number of the other, and you can ask questions. You decide later.</Text>
            <Button busy={busy} label="I look at it" onPress={() => void run(() => act('screen').catch((e: unknown) => say(whyOf(e))))} />
          </>
        )}
        {isChecking && (
          <>
            <Button icon={MessageCircle} disabled={questions.length >= MAX_QUESTIONS} label="Ask a question" onPress={show('question')} tone="soft" />
            <Button icon={CalendarDays} label={meeting ? 'Change the meeting' : 'Plan a meeting'} onPress={show('meeting')} tone={status === 'screening' || meeting?.answer === 'other_time' ? 'primary' : 'soft'} />
            {status === 'meeting' && <Button label="Approve" onPress={show('approve')} />}
            <Button label="Reject" onPress={show('reject')} tone="danger" />
          </>
        )}
        {status === 'approved' && agreement && (
          <>
            <Text>{agreement.signedAt ? `Signed by ${agreement.signedName}, ${showTime(agreement.signedAt)}. Agree on a day, and hand over ${animal.name} with the code from the app of the applicant.` : `The applicant can sign until ${showTime(agreement.signBy)}. After that the application ends, and you can choose again.`}</Text>
            {agreement.signedAt && <Button label={`Hand over ${animal.name}`} onPress={show('handOver')} />}
          </>
        )}
        {agreement && <Link label="Read the agreement" onPress={show('agreement')} />}
      </Box>

      {comeback && (
        <Box alert={!comeback.returnedAt}>
          <Strong>{comeback.returnedAt ? `${animal.name} came back` : `It does not work out with ${animal.name}`}</Strong>
          <Text>{comeback.reason}</Text>
          {comeback.returnedAt ? <Text>Since {showTime(comeback.returnedAt)}. You find the listing as a draft under Animals.</Text> : (
            <>
              <Text>{comeback.day ? `You expect them ${showTime(comeback.day)}.` : 'Please call today and agree on a day.'}</Text>
              <Button label={comeback.day ? 'Change the day' : 'Set the day'} onPress={show('returnDay')} tone={comeback.day ? 'soft' : 'primary'} />
              <Button label={`${animal.name} is back`} onPress={show('returned')} tone={comeback.day ? 'primary' : 'soft'} />
            </>
          )}
        </Box>
      )}

      {data.followUps.length > 0 && <Heading>After the adoption</Heading>}
      {data.followUps.map((one) => (
        <Box alert={!comeback && (one.isLate || (one.sentAt !== null && !one.answeredAt))} key={one.id}>
          <Strong>{one.months === 1 ? 'After 1 month' : `After ${one.months} months`}</Strong>
          {one.sentAt ? (
            <>
              <Text>{one.note}</Text>
              <Photos photos={one.photos} />
              {one.answer ? <Text tone="muted">You: {one.answer}</Text> : <Button label="Answer" onPress={() => setOpen({ id: one.id, name: 'followUp' })} tone="soft" />}
            </>
          ) : <Text tone={one.isLate && !comeback ? 'danger' : 'muted'}>{one.isLate && !comeback ? `The photos were due on ${showDay(one.dueOn)}. Please call.` : `Photos are due on ${showDay(one.dueOn)}.`}</Text>}
        </Box>
      ))}

      {meeting && (
        <Box alert={status === 'meeting' && meeting.answer === 'other_time'}>
          <Strong>{meeting.kind === 'visit' ? 'Meeting' : 'Visit at their home'}</Strong>
          <Text>{showTime(meeting.at)}</Text>
          <Text>{meeting.place}</Text>
          {meeting.note ? <Text tone="muted">{meeting.note}</Text> : null}
          <Text tone={meeting.answer === 'other_time' ? 'danger' : 'muted'}>{meeting.answer === 'confirmed' ? 'The applicant comes.' : meeting.answer === 'waiting' ? 'The applicant has not answered yet.' : `Asks for another time: ${meeting.wish}`}</Text>
        </Box>
      )}

      <Customer address={applicant.address} customer={{ name: applicant.fullName, phone: applicant.phone }} />
      <Box>
        <Line name="Age" value={`${applicant.age} years`} />
        <Line name="City" value={applicant.city} />
        {!applicant.address && (status === 'submitted' || status === 'screening') && <Text size="caption" tone="muted">You see the address when a meeting is planned.</Text>}
        {home ? (
          <>
            <Text>{homeLine(home)}</Text>
            {home.landlordAllows === false && <Text tone="danger">The landlord does not allow animals.</Text>}
            <Line name="Ages of the children" value={home.childrenAges.join(', ') || 'No children'} />
            {animal.noSmallChildren && home.childrenAges.some((age) => age < 8) && <Text tone="danger">You wrote: no small children.</Text>}
            <Line name="Alone each day" value={`${home.hoursAlone} hours`} />
            {home.otherPets ? <Text>Other pets: {home.otherPets}</Text> : null}
            <Strong>Why</Strong>
            <Text>{data.why}</Text>
            {home.experience ? <><Strong>Experience</Strong><Text>{home.experience}</Text></> : null}
          </>
        ) : <Text size="caption" tone="muted">This application has ended, so the answers of the applicant are not shown any more.</Text>}
        <Photos photos={data.photos} />
      </Box>
      {home && questions.length > 0 && <Heading>Questions</Heading>}
      {home && questions.map((one) => <Box key={one.id}><Strong>{one.question}</Strong><Text tone={one.answeredAt ? 'body' : 'muted'}>{one.answeredAt ? one.answer : 'No answer yet'}</Text></Box>)}
    </Page>
  )
}

/** "24/12/2026" and "17:30" in India. Undefined when one of them is wrong. */
const momentOf = (date: string, clock: string) => {
  const day = toDay(date)
  return day && /^([01]\d|2[0-3]):[0-5]\d$/.test(clock) ? new Date(`${day}T${clock}:00+05:30`).toISOString() : undefined
}
const WHEN = 'Write the day as 24/12/2026 and the time as 17:30.'
function When({ date, clock, onDate, onClock }: { date: string; clock: string; onDate: (date: string) => void; onClock: (clock: string) => void }) {
  return (
    <Row>
      <Fill><Input keyboardType="number-pad" label="Day" maxLength={10} onChangeText={(next) => onDate(maskDate(next))} placeholder="DD/MM/YYYY" value={date} /></Fill>
      <Fill><Input keyboardType="number-pad" label="Time (24 hours)" maxLength={5} onChangeText={(next) => onClock(maskClock(next))} placeholder="17:30" value={clock} /></Fill>
    </Row>
  )
}
const clockOf = (at: string) => new Date(Date.parse(at) + 330 * 60_000).toISOString().slice(11, 16)

function MeetingSheet({ application: { meeting, shelter, applicant }, onClose, onSend }: SheetProps & { application: ApplicationDto }) {
  const [kind, setKind] = useState<'visit' | 'home_check'>(meeting?.kind ?? 'visit')
  const [date, setDate] = useState(() => dayInForm(meeting ? today(new Date(meeting.at)) : addDays(today(), 1)))
  const [clock, setClock] = useState(meeting ? clockOf(meeting.at) : '')
  const [place, setPlace] = useState(meeting?.place ?? shelter.addressLine)
  const [note, setNote] = useState(meeting?.note ?? '')
  const { busy, problem, send } = useSend(onSend, onClose)
  const choose = (next: typeof kind) => {
    setKind(next)
    setPlace(next === 'visit' ? shelter.addressLine : applicant.address?.line ?? 'At your home')
  }
  const save = () => {
    const body = { at: momentOf(date, clock), kind, note, place }
    send(body, { ...wrongIn(planMeetingSchema, body), ...(body.at ? {} : { at: WHEN }) })
  }
  return (
    <Sheet onClose={onClose} title={meeting ? 'Change the meeting' : 'Plan a meeting'}>
      {meeting?.answer === 'other_time' && <Text>The applicant wrote: {meeting.wish}</Text>}
      <Choices label="What" onPress={choose} options={[['visit', 'They visit you'], ['home_check', 'You visit their home']] as const} value={kind} />
      <When clock={clock} date={date} onClock={setClock} onDate={setDate} />
      {problem('at')}
      <Input label="Place" maxLength={200} onChangeText={setPlace} value={place} />
      {problem('place')}
      <Input label="Note (optional)" maxLength={500} multiline onChangeText={setNote} value={note} />
      {problem('note', 'all')}
      {!meeting && <Text size="caption" tone="muted">From now on you also see the address of the applicant.</Text>}
      <Button busy={busy} label="Send to the applicant" onPress={save} />
    </Sheet>
  )
}

function ApproveSheet({ animal, name, onClose, onSend }: SheetProps & { animal: string; name: string }) {
  const [agreement, setAgreement] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`Give ${animal} to ${name}?`}>
      <Text tone="muted">Only one person can be approved at a time. The others wait until {animal} is handed over. After you send it, the text cannot be changed.</Text>
      <Text size="caption" tone="muted">We add four points: {animal} goes back to you first if it does not work out, is never sold, you may visit, and gets a vet when ill.</Text>
      <Input label="What you agree on" maxLength={4000} multiline onChangeText={setAgreement} value={agreement} />
      {problem('agreement', 'all')}
      <Button busy={busy} label="Approve and send" onPress={() => send({ agreement }, wrongIn(approveApplicationSchema, { agreement }))} />
    </Sheet>
  )
}

function RejectSheet({ name, onClose, onSend }: SheetProps & { name: string }) {
  const [reason, setReason] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="Reject this application?">
      <Text tone="muted">{name} reads your words. Please be kind, and say what the animal needs instead.</Text>
      <Input label="Why it does not fit" maxLength={500} multiline onChangeText={setReason} value={reason} />
      {problem('reason', 'all')}
      <Button busy={busy} label="Reject" onPress={() => send({ reason }, wrongIn(rejectApplicationSchema, { reason }))} tone="danger" />
    </Sheet>
  )
}

function HandOverSheet({ animal, onClose, onSend }: SheetProps & { animal: string }) {
  const [code, setCode] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`${animal} goes home`}>
      <Text tone="muted">Ask for the code in the app of the applicant when {animal} is with them. All other applications then get a kind message, and the listing ends.</Text>
      <Input keyboardType="number-pad" label="Code of the applicant" maxLength={4} onChangeText={setCode} value={code} />
      {problem('code', 'all')}
      <Button busy={busy} label="Finish the adoption" onPress={() => send({ code }, wrongIn(handOverSchema, { code }))} />
    </Sheet>
  )
}

function ReturnDaySheet({ animal, onClose, onSend }: SheetProps & { animal: string }) {
  const [date, setDate] = useState(() => dayInForm(addDays(today(), 1)))
  const [clock, setClock] = useState('')
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  const save = () => {
    const body = { day: momentOf(date, clock), note }
    send(body, { ...wrongIn(planReturnSchema, body), ...(body.day ? {} : { day: WHEN }) })
  }
  return (
    <Sheet onClose={onClose} title={`When does ${animal} come back?`}>
      <When clock={clock} date={date} onClock={setClock} onDate={setDate} />
      {problem('day')}
      <Input label="What to bring (optional)" maxLength={300} multiline onChangeText={setNote} value={note} />
      {problem('note', 'all')}
      <Button busy={busy} label="Tell the family" onPress={save} />
    </Sheet>
  )
}

function ReturnedSheet({ animal, onClose, onSend }: SheetProps & { animal: string }) {
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`Is ${animal} back with you?`}>
      <Text tone="muted">The profile of {animal} is then put away in the app of the family. The listing becomes a draft again, with its history.</Text>
      <Input label="How the animal is (optional, only for you)" maxLength={500} multiline onChangeText={setNote} value={note} />
      {problem('all')}
      <Button busy={busy} label={`Yes, ${animal} is back`} onPress={() => send({ note })} />
    </Sheet>
  )
}
