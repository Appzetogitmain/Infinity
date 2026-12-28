import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { answerMeetingSchema, answerQuestionSchema, applicationSchema, askReturnSchema, sendFollowUpSchema, signAgreementSchema } from '@shared/contracts/pet-care/adoption'
import type { ApplicationDto, FollowUpDto } from '@shared/contracts/pet-care/adoption'
import type { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { useLoad } from '../../kit/useLoad'
import { AddPhotos, ReportSheet, animalLine, applicationStep, applicationSteps, applicationWords } from './AdoptionParts'
import { problemsOf, showDay, showTime } from './model'
import { Body, Btn, CancelSheet, Check, Failed, Field, Header, Line, Loading, Photo, Photos, SectionHead, Sheet, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { whyOf } from './why'

const withdrawReasons = ['My plans changed', 'We cannot take an animal now', 'I found another animal', 'Another reason'] as const
const open = (url: string) => void Linking.openURL(url).catch(() => undefined)
type Open = { name: 'withdraw' | 'time' | 'sign' | 'return' | 'report' } | { name: 'question'; id: string; question: string } | { name: 'photos'; one: FollowUpDto }

/** One application: what the shelter asks, the meeting, the agreement, the way home and how it goes after. */
export function Application({ id, user, onBack, onChanged, onOpenPet, onPetsChanged }: {
  id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onOpenPet: (petId: string) => Promise<void>; onPetsChanged: () => Promise<unknown>
}) {
  const path = `/pet-care/adoption/applications/${id}`
  const load = useCallback(() => api(path, applicationSchema), [path])
  const { data, error, reload } = useLoad(load, 12_000)
  const [sheet, setSheet] = useState<Open>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const close = () => setSheet(undefined)
  const send = async (step: string, body: object = {}) => {
    await api(`${path}/${step}`, applicationSchema, { body, method: 'POST' })
    await Promise.all([reload(), onChanged(), ...(step === 'return' || step === 'stay' ? [onPetsChanged()] : [])])
  }
  const tap = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name)
    setProblem('')
    try {
      await action()
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy('')
  }
  if (!data) return <><Header onBack={onBack} title="Your application" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, animal, shelter, meeting, agreement, comeback, petId } = data
  const { label, tone } = applicationWords[status]
  const step = applicationStep(status)
  const isHome = status === 'adopted' && !comeback?.returnedAt
  const canAnswer = status === 'screening' || status === 'meeting'
  return (
    <>
      <Header onBack={onBack} title={isHome ? animal.name : `Adopting ${animal.name}`} />
      <Body>
        <View style={box.card}>
          <View style={box.row}>
            <Photo icon={icons.paw} style={styles.photo} uri={animal.photos[0]!} />
            <View style={styles.words}><Words style={text.strong}>{animal.name}</Words><Words>{animalLine(animal)}</Words></View>
          </View>
          <View style={styles.start}><StatusPill label={comeback ? (comeback.returnedAt ? 'Back at the shelter' : 'Goes back to the shelter') : label} tone={comeback ? 'off' : tone} /></View>
          {status === 'submitted' && <Words>{data.isAnswerLate ? `${shelter.name} has not answered in time. Our team knows it and calls them. Your application stays open.` : `${shelter.name} answers before ${showTime(data.answerBy)}.`}</Words>}
          {status === 'screening' && <Words>The shelter reads your answers and may call you. Then you plan a meeting.</Words>}
          {data.endReason !== '' && <Words>{data.endReason}</Words>}
          {step >= 0 && !comeback && <Timeline names={applicationSteps} step={step} />}
        </View>
        {problem !== '' && <Words style={text.error}>{problem}</Words>}

        {status === 'approved' && agreement && (
          <View style={[box.card, { borderColor: k.accent }]}>
            <Words style={text.strong}>{agreement.signedAt ? 'Your agreement' : 'The shelter says yes'}</Words>
            {!agreement.signedAt && <Words>Read the agreement and sign it before {showTime(agreement.signBy)}. After that the application ends, and others can be chosen.</Words>}
            <Btn label={agreement.signedAt ? 'Read the agreement' : 'Read and sign'} onPress={() => setSheet({ name: 'sign' })} tone={agreement.signedAt ? 'plain' : 'accent'} />
          </View>
        )}
        {data.code && (
          <View style={styles.code}>
            <Words>Read this to the shelter when you take {animal.name} home</Words>
            <Words style={styles.digits}>{data.code}</Words>
            <Words style={text.small}>Agree on a day with the shelter. Give the code only when the animal is with you.</Words>
          </View>
        )}
        {isHome && petId && !comeback && (
          <View style={box.card}>
            <Words style={text.strong}>Welcome home, {animal.name}</Words>
            <Words>The profile has everything the shelter knows, with the vaccinations. A first visit to a vet in the next two weeks is a good idea, also when all is well. You find one on the first page under vets and clinics.</Words>
            <Btn busy={busy === 'pet'} icon={icons.paw} label={`Open ${animal.name}'s profile`} onPress={() => void tap('pet', () => onOpenPet(petId))} />
          </View>
        )}

        {comeback && (
          <View style={box.card}>
            <Words style={text.strong}>{comeback.returnedAt ? `${animal.name} is back at the shelter` : `${animal.name} goes back to the shelter`}</Words>
            {comeback.returnedAt ? <Words>Since {showTime(comeback.returnedAt)}. Thank you for bringing {animal.name} back safely. The shelter looks for a new home.</Words>
              : comeback.day ? <Words>Bring {animal.name} on {showTime(comeback.day)}.{comeback.note ? ` ${comeback.note}` : ''}</Words>
              : <Words>The shelter knows it and tells you a day. Please do not give {animal.name} to anyone else.</Words>}
            {!comeback.returnedAt && <Btn busy={busy === 'stay'} label={`${animal.name} stays after all`} onPress={() => void tap('stay', () => send('stay'))} tone="plain" />}
          </View>
        )}
        {!comeback && data.followUps.map((one) => (
          <View key={one.id} style={[box.card, one.isDue && { borderColor: k.accent }]}>
            <Words style={text.strong}>How is {animal.name} after {one.months === 1 ? '1 month' : `${one.months} months`}?</Words>
            {one.sentAt ? <><Words>{one.note}</Words><Photos photos={one.photos} />{one.answer !== '' && <Words>{shelter.name}: {one.answer}</Words>}</>
              : one.isDue ? <><Words>The shelter would love to see some photos.</Words><Btn icon={icons.camera} label="Send photos" onPress={() => setSheet({ name: 'photos', one })} /></>
              : <Words>The shelter asks for photos on {showDay(one.dueOn)}.</Words>}
          </View>
        ))}

        {meeting && step >= 2 && status !== 'adopted' && (
          <View style={[box.card, status === 'meeting' && meeting.answer === 'waiting' && { borderColor: k.accent }]}>
            <Words style={text.strong}>{meeting.kind === 'visit' ? `You meet ${animal.name}` : 'The shelter visits your home'}</Words>
            <Line name="When" value={showTime(meeting.at)} />
            <Line name="Where" value={meeting.place} />
            {meeting.note !== '' && <Words>{meeting.note}</Words>}
            {meeting.answer === 'confirmed' && <Words>You said yes.</Words>}
            {meeting.answer === 'other_time' && <Words>You asked for another time: {meeting.wish}</Words>}
            {status === 'meeting' && meeting.answer === 'waiting' && <Btn busy={busy === 'yes'} label="Yes, that works" onPress={() => void tap('yes', () => send('meeting', { answer: 'confirmed' }))} />}
            {status === 'meeting' && meeting.answer !== 'other_time' && <View style={styles.start}><TextLink label="Ask for another time" onPress={() => setSheet({ name: 'time' })} /></View>}
          </View>
        )}
        {data.questions.length > 0 && <SectionHead title="Questions of the shelter" />}
        {data.questions.map((one) => (
          <View key={one.id} style={[box.card, canAnswer && !one.answeredAt && { borderColor: k.accent }]}>
            <Words style={text.strong}>{one.question}</Words>
            {one.answeredAt ? <Words>{one.answer}</Words> : !canAnswer && <Words>You did not answer this.</Words>}
            {canAnswer && (one.answeredAt ? <View style={styles.start}><TextLink label="Change your answer" onPress={() => setSheet({ id: one.id, name: 'question', question: one.question })} /></View> : <Btn label="Answer" onPress={() => setSheet({ id: one.id, name: 'question', question: one.question })} />)}
          </View>
        ))}

        <View style={box.card}>
          <Words style={text.strong}>{shelter.name}</Words>
          <Words>{[shelter.addressLine, shelter.area, shelter.city].filter(Boolean).join(', ')}</Words>
          {shelter.phone ? <Btn icon={icons.phone} label="Call the shelter" onPress={() => open(`tel:+91${shelter.phone}`)} tone="plain" /> : <Words style={text.small}>You see the phone number when the shelter has answered.</Words>}
        </View>
        {data.home && <Answers application={data} home={data.home} />}
        {status === 'adopted' && agreement && <Btn label="Read the agreement" onPress={() => setSheet({ name: 'sign' })} tone="plain" />}
        {data.canWithdraw && <Btn label="Withdraw the application" onPress={() => setSheet({ name: 'withdraw' })} tone="danger" />}
        {isHome && !comeback && <Btn label="It does not work out" onPress={() => setSheet({ name: 'return' })} tone="danger" />}
        <View style={styles.center}><TextLink label="Report this shelter" onPress={() => setSheet({ name: 'report' })} tint={k.danger} /></View>
      </Body>
      {sheet?.name === 'withdraw' && <CancelSheet label="Withdraw" onCancel={(reason) => send('withdraw', { reason })} onClose={close} reasons={withdrawReasons} />}
      {sheet?.name === 'report' && <ReportSheet id={data.listingId} onClose={close} />}
      {sheet?.name === 'question' && (
        <WordsSheet button="Send" label="Your answer" max={1000} name="answer" onClose={close} onSend={(body) => send(`questions/${sheet.id}`, body)} schema={answerQuestionSchema} title={sheet.question} />
      )}
      {sheet?.name === 'time' && (
        <WordsSheet about="The shelter then plans it again." button="Send" extra={{ answer: 'other_time' }} label="Which days and times are possible?" max={300} name="wish" onClose={close} onSend={(body) => send('meeting', body)} schema={answerMeetingSchema} title="Another time" />
      )}
      {sheet?.name === 'return' && (
        <WordsSheet
          about={`It can happen, and nobody blames you. ${animal.name} goes back to ${shelter.name} first. They hear of it at once and agree on a day with you. Please keep ${animal.name} safe until then.`} button="Tell the shelter" isDanger label="What happened?" max={500} name="reason"
          onClose={close} onSend={(body) => send('return', body)} schema={askReturnSchema} title="It does not work out"
        />
      )}
      {sheet?.name === 'photos' && <FollowUpSheet animal={animal.name} onClose={close} onSend={(body) => send(`follow-ups/${sheet.one.id}`, body)} user={user} />}
      {sheet?.name === 'sign' && agreement && <SignSheet agreement={agreement} name={data.applicant.fullName} onClose={close} onSend={(body) => send('sign', body)} />}
    </>
  )
}

/** What was sent, to read again. */
function Answers({ application: { applicant, why, photos }, home }: { application: ApplicationDto; home: NonNullable<ApplicationDto['home']> }) {
  const [isOpen, setOpen] = useState(false)
  if (!isOpen) return <View style={styles.center}><TextLink label="See your answers" onPress={() => setOpen(true)} /></View>
  return (
    <View style={box.card}>
      <Words style={text.strong}>{applicant.fullName}, {applicant.age} years</Words>
      <Line name="Home" value={`${home.type === 'flat' ? 'Flat' : 'House'}, ${home.owned === 'own' ? 'our own' : `rented, ${home.landlordAllows ? 'animals allowed' : 'animals not allowed'}`}`} />
      <Line name="Garden" value={home.hasGarden ? 'Yes' : 'No'} />
      <Line name="People" value={String(home.people)} />
      <Line name="Ages of children" value={home.childrenAges.join(', ') || 'None'} />
      <Line name="Alone each day" value={`${home.hoursAlone} hours`} />
      {home.otherPets !== '' && <Words>Other pets: {home.otherPets}</Words>}
      <Words>{why}</Words>
      {home.experience !== '' && <Words>{home.experience}</Words>}
      <Photos photos={photos} />
    </View>
  )
}

/** Runs the request of a sheet after the same check as on the server, and keeps the problems by field. */
function useSheet(schema: z.ZodType, onSend: (body: object) => Promise<unknown>, onClose: () => void) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const send = async (body: object) => {
    const checked = schema.safeParse(body)
    if (!checked.success) return setErrors(problemsOf(checked.error.issues))
    setBusy(true)
    setErrors({})
    try {
      await onSend(checked.data as object)
      onClose()
    } catch (e) {
      setErrors({ all: whyOf(e) })
      setBusy(false)
    }
  }
  return { busy, errors, send }
}

function WordsSheet({ title, about, label, button, name, max, schema, extra, isDanger = false, onClose, onSend }: {
  title: string; about?: string; label: string; button: string; name: string; max: number; schema: z.ZodType; extra?: object; isDanger?: boolean; onClose: () => void; onSend: (body: object) => Promise<unknown>
}) {
  const [words, setWords] = useState('')
  const { busy, errors, send } = useSheet(schema, onSend, onClose)
  const wrong = errors[name]
  return (
    <Sheet footer={<Btn busy={busy} label={button} onPress={() => void send({ ...extra, [name]: words })} tone={isDanger ? 'danger' : 'accent'} />} onClose={onClose} title={title}>
      {about && <Words>{about}</Words>}
      <Field label={label} maxLength={max} multiline onChangeText={setWords} value={words} {...(wrong ? { error: wrong } : {})} />
      {errors.all ? <Words style={text.error}>{errors.all}</Words> : null}
    </Sheet>
  )
}

function FollowUpSheet({ animal, user, onClose, onSend }: { animal: string; user: User; onClose: () => void; onSend: (body: object) => Promise<unknown> }) {
  const [photos, setPhotos] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [isAdding, setAdding] = useState(false)
  const { busy, errors, send } = useSheet(sendFollowUpSchema, onSend, onClose)
  return (
    <Sheet footer={<Btn busy={busy} disabled={isAdding} label="Send to the shelter" onPress={() => void send({ note, photos })} />} onClose={onClose} title={`How is ${animal}?`}>
      <AddPhotos error={errors.photos} label="Photos of today" max={6} onBusy={setAdding} onChange={setPhotos} photos={photos} user={user} />
      <Field label="How is it going?" maxLength={1000} multiline onChangeText={setNote} value={note} {...(errors.note ? { error: errors.note } : {})} />
      {errors.all ? <Words style={text.error}>{errors.all}</Words> : null}
    </Sheet>
  )
}

function SignSheet({ agreement, name: fullName, onClose, onSend }: { agreement: NonNullable<ApplicationDto['agreement']>; name: string; onClose: () => void; onSend: (body: object) => Promise<unknown> }) {
  const [name, setName] = useState('')
  const [isAgreed, setAgreed] = useState(false)
  const { busy, errors, send } = useSheet(signAgreementSchema, onSend, onClose)
  const { signedAt } = agreement
  return (
    <Sheet footer={signedAt ? <Btn label="Close" onPress={onClose} /> : <Btn busy={busy} label="Sign" onPress={() => void send({ isAgreed, name })} />} onClose={onClose} title="Adoption agreement">
      <Words style={{ color: k.text }}>{agreement.text}</Words>
      {signedAt ? <Words style={text.strong}>Signed by {agreement.signedName}, {showTime(signedAt)}</Words> : (
        <>
          <Check label="I have read this and I agree" on={isAgreed} onChange={setAgreed} />
          {errors.isAgreed ? <Words style={text.error}>{errors.isAgreed}</Words> : null}
          <Field autoCapitalize="words" label={`Type your full name: ${fullName}`} maxLength={80} onChangeText={setName} value={name} {...(errors.name ? { error: errors.name } : {})} />
          {errors.all ? <Words style={text.error}>{errors.all}</Words> : null}
        </>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  code: { alignItems: 'center', backgroundColor: k.tint, borderRadius: 22, gap: 6, padding: 16 },
  digits: { color: k.dark, fontSize: 34, fontWeight: '800', letterSpacing: 8, lineHeight: 42 },
  photo: { borderRadius: 18, height: 72, width: 72 },
  start: { alignItems: 'flex-start' },
  words: { flex: 1, gap: 3 },
})
