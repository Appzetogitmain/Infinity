import { useState } from 'react'
import { Linking, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { packSchema } from '@shared/contracts/pet-care/packs'
import { acceptPlanSchema, kindPromise, noGuarantee, planReasonSchema, planSchema, skillStateNames } from '@shared/contracts/pet-care/training'
import type { PlanDto, SkillState } from '@shared/contracts/pet-care/training'
import { api } from '../../api'
import type { User } from '../../auth'
import { newId, rupees } from '../../kit/format'
import { lessonWords, planWords, usePlan } from './TrainingParts'
import { bookingWords, problemsOf, showDay, showTime, today } from './model'
import { Body, Btn, CancelSheet, Check, Failed, Field, Header, Line, Loading, Option, Photos, Press, SectionHead, Sheet, StatusPill, TextLink, Words, box, icons, k, text } from './parts'
import { CancelNote, PaySheet, cancelReasons } from './sheets'
import { whyOf } from './why'

const open = (url: string) => Linking.openURL(url)
const skillTones: Record<SkillState, 'live' | 'done' | 'off'> = { new: 'off', practising: 'live', done: 'done' }
const dayOfTime = (at: string) => showDay(today(new Date(at)))
const inWords = (at: string) => showTime(at).replace(/^T/, 't')

/** One plan: reading and answering it, its lessons, skills and homework, and the summary at the end. */
export function Plan({ id, user, onBack, onChanged, onBook, onLesson, onFind }: {
  id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onBook: () => void; onLesson: (id: string) => void; onFind: () => void
}) {
  const path = `/pet-care/training/plans/${id}`
  const { data: plan, error, reload } = usePlan(id, 15_000)
  const [sheet, setSheet] = useState<'accept' | 'decline' | 'pay' | 'cancel'>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const close = () => setSheet(undefined)
  const refresh = () => Promise.all([reload(), onChanged()])
  const act = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name)
    setProblem('')
    try {
      await action()
      await refresh()
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy('')
  }
  if (!plan) return <><Header onBack={onBack} title="Training plan" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { state, pack, pet, provider } = plan
  const { label, tone } = planWords[state]
  const isPaid = pack !== null && state !== 'accepted'
  return (
    <>
      <Header onBack={onBack} title={plan.name} />
      <Body>
        <View style={box.card}>
          <View style={box.between}><Words style={[text.strong, box.fill]}>For {pet.name}, by {provider.name}</Words><StatusPill label={label} tone={tone} /></View>
          {plan.answerBy && <Words>Please answer before {inWords(plan.answerBy)}.</Words>}
          {state === 'active' && pack && (
            <>
              <Line name="Lessons left" strong value={`${pack.left} of ${plan.units}`} />
              {pack.booked > 0 && <Line name="Booked" value={lessonWords(pack.booked)} />}
              {pack.endsOn && <Line name="Last day" value={showDay(pack.endsOn)} />}
              {plan.ownerLessons > 0 && <Line name="Lessons you came to" value={`${plan.ownerCame}, at least ${plan.ownerLessons} needed`} />}
              {plan.canBook && <Btn label="Book a lesson" onPress={onBook} />}
              {!provider.isAvailable && <Words>{provider.name} takes no bookings right now. If this lasts until the last day, the lessons that are left are given back.</Words>}
              <Words style={text.small}>
                {plan.freeMissesLeft > 0 ? `You can miss ${lessonWords(plan.freeMissesLeft)} without losing ${plan.freeMissesLeft === 1 ? 'it' : 'them'}. After that a missed lesson is used up.` : 'A lesson you miss from now on is used up. Cancelling before the start is free.'}
              </Words>
            </>
          )}
          {state === 'accepted' && pack && (
            <>
              {pack.payBy && <Words>Pay before {inWords(pack.payBy)}. After that you can answer the plan again.</Words>}
              {pack.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(pack.duePaise)}`} onPress={() => setSheet('pay')} />}
            </>
          )}
          {state === 'done' && <Words>The lessons are over. {provider.name} writes a summary for you.</Words>}
          {plan.reason !== '' && <Words>{plan.reason}</Words>}
          {pack && pack.refundPaise > 0 && <Line name="Given back to your wallet" value={rupees(pack.refundPaise)} />}
        </View>
        {problem !== '' && <Words style={text.error}>{problem}</Words>}

        {plan.summary !== '' && <><SectionHead title="How it went" /><View style={box.card}><Words>{plan.summary}</Words></View></>}
        {plan.canContinue && (
          <View style={box.card}>
            <Words style={text.strong}>Go on with training?</Words>
            {plan.hasAskedToContinue ? <Words>{provider.name} knows that you want a new plan, and writes it for you.</Words> : (
              <>
                <Words>The assessment of {showDay(plan.assessment.day)} still counts, so {provider.name} can write a new plan without another one.</Words>
                <Btn busy={busy === 'continue'} label="Ask for a new plan" onPress={() => void act('continue', () => api(`${path}/continue`, planSchema, { method: 'POST' }))} />
              </>
            )}
          </View>
        )}
        {(state === 'finished' || state === 'cancelled') && !plan.canContinue && <Btn label="Find a trainer" onPress={onFind} tone="plain" />}

        {state === 'offered' && <Terms plan={plan} />}
        <SectionHead title="Skills" />
        <View style={box.card}>
          {plan.skills.map((skill) => (
            <View key={skill.id} style={box.between}><Words style={box.fill}>{skill.name}</Words>{isPaid && <StatusPill label={skillStateNames[skill.state]} tone={skillTones[skill.state]} />}</View>
          ))}
        </View>
        {isPaid && <Homework busy={busy} onDone={(homeworkId, isDone) => void act(homeworkId, () => api(`${path}/homework/${homeworkId}/done`, planSchema, { body: { isDone }, method: 'POST' }))} onProblem={setProblem} plan={plan} />}

        {plan.lessons.length > 0 && <SectionHead title="Lessons" />}
        {plan.lessons.map((lesson) => {
          const words = bookingWords[lesson.status]
          return (
            <Press accessibilityLabel={`Lesson, ${showTime(lesson.startsAt)}, ${words.label}`} key={lesson.id} onPress={() => onLesson(lesson.id)} style={box.card}>
              <View style={box.between}><Words style={[text.strong, box.fill]}>{showTime(lesson.startsAt)}</Words><StatusPill label={words.label} tone={words.tone} /></View>
              {lesson.ownerCame && <Words>You were there</Words>}
            </Press>
          )
        })}
        {state !== 'offered' && <Terms plan={plan} />}

        {state === 'offered' && (
          <>
            <Btn disabled={busy !== ''} label="Say yes to this plan" onPress={() => setSheet('accept')} />
            <Btn disabled={busy !== ''} label="No, thank you" onPress={() => setSheet('decline')} tone="plain" />
          </>
        )}
        <Btn icon={icons.phone} label={`Call ${provider.name}`} onPress={() => void open(`tel:+91${provider.phone}`).catch(() => setProblem('This phone cannot make calls.'))} tone="plain" />
        {state === 'active' && pack && pack.booked > 0 && <Words>To cancel the plan, first cancel the lessons that are booked.</Words>}
        {pack?.canCancel && (
          <>
            <CancelNote paidPaise={state === 'active' ? pack.totalPaise : 0} refundPaise={pack.cancelRefundPaise} />
            {state === 'active' && <Words style={text.small}>Lessons you did not use are paid back at the price you paid for each. After the last day nothing is paid back.</Words>}
            <Btn label={state === 'active' ? 'Cancel the plan' : 'Do not buy it now'} onPress={() => setSheet('cancel')} tone="danger" />
          </>
        )}
      </Body>
      {sheet === 'accept' && <AcceptSheet onClose={close} onDone={async () => {
        await refresh()
        setSheet('pay')
      }} onStale={refresh} path={path} plan={plan} />}
      {sheet === 'decline' && <DeclineSheet onClose={close} onDone={refresh} path={path} />}
      {sheet === 'pay' && pack && pack.duePaise > 0 && <PaySheet duePaise={pack.duePaise} isOnlineOnly onClose={close} onDone={refresh} orderId={pack.id} user={user} />}
      {sheet === 'cancel' && pack && (
        <CancelSheet label={state === 'active' ? 'Cancel plan' : 'Do not buy'} onCancel={async (reason) => {
          await api(`/pet-care/packs/${pack.id}/cancel`, packSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
    </>
  )
}

/** What the owner says yes to. */
function Terms({ plan }: { plan: PlanDto }) {
  return (
    <>
      <SectionHead title="The plan" />
      <View style={box.card}>
        <Words style={text.strong}>What you want to reach</Words>
        <Words>{plan.goals}</Words>
        <Words style={text.strong}>How it is taught</Words>
        <Words>{plan.method}</Words>
        <Words>The trainer promises: {kindPromise}</Words>
      </View>
      <View style={box.card}>
        <Line name="Lessons" value={String(plan.units)} />
        <Line name="Lessons you come to" value={plan.ownerLessons ? `at least ${plan.ownerLessons}` : 'as you like'} />
        <Line name="To use within" value={`${plan.validDays} days from the payment`} />
        <Line name="Price of all lessons" strong value={rupees(plan.pricePaise)} />
        <Words>{noGuarantee}</Words>
      </View>
    </>
  )
}

function Homework({ plan: { homework }, busy, onDone, onProblem }: { plan: PlanDto; busy: string; onDone: (id: string, isDone: boolean) => void; onProblem: (problem: string) => void }) {
  return (
    <>
      <SectionHead title="Homework" />
      {homework.length === 0 && <Words>Your trainer writes here what to practise at home.</Words>}
      {homework.map((one) => (
        <View key={one.id} style={box.card}>
          <Words style={text.small}>{dayOfTime(one.createdAt)}</Words>
          <Words>{one.text}</Words>
          <Photos photos={one.photos} />
          {one.videoUrl !== '' && <TextLink label="Watch the video" onPress={() => void open(one.videoUrl).catch(() => onProblem('The video could not be opened.'))} />}
          {busy === one.id ? <Words>One moment</Words> : <Option label="We practised this" on={one.doneAt !== null} onPress={() => busy === '' && onDone(one.id, one.doneAt === null)} role="checkbox" />}
        </View>
      ))}
    </>
  )
}

function AcceptSheet({ plan, path, onClose, onDone, onStale }: { plan: PlanDto; path: string; onClose: () => void; onDone: () => Promise<unknown>; onStale: () => Promise<unknown> }) {
  // What was on the screen when it was opened: a plan that changes behind the sheet is not bought by accident.
  const [read] = useState(plan)
  const [key] = useState(newId)
  const [isUnderstood, setUnderstood] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [isStale, setStale] = useState(false)
  const accept = async () => {
    const body = acceptPlanSchema.safeParse({ expectedTotalPaise: read.pricePaise, isUnderstood, offeredAt: read.offeredAt })
    if (!body.success) return setError(problemsOf(body.error.issues).isUnderstood ?? 'Read the plan again.')
    setBusy(true)
    setError('')
    try {
      await api(`${path}/accept`, planSchema, { body: body.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      await onDone()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
      if (e instanceof ApiRequestError && ['PLAN_CHANGED', 'PRICE_CHANGED', 'WRONG_STATE', 'TOO_LATE'].includes(e.code ?? '')) {
        setStale(true)
        void onStale()
      }
    }
  }
  return (
    <Sheet footer={isStale ? <Btn label="Read the plan again" onPress={onClose} /> : <Btn busy={busy} label="Go to the payment" onPress={() => void accept()} />} onClose={onClose} title="Say yes to the plan">
      <Line name={lessonWords(read.units)} strong value={rupees(read.pricePaise)} />
      <Words>You pay online now, and then you book the lessons one by one. If you stop later, lessons you did not use are paid back at the price for each.</Words>
      <Check about={noGuarantee} label="I understand that results are not guaranteed" on={isUnderstood} onChange={setUnderstood} />
      {read.ownerLessons > 0 && <Words>You promise to come to at least {lessonWords(read.ownerLessons)}.</Words>}
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

function DeclineSheet({ path, onClose, onDone }: { path: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async () => {
    const body = planReasonSchema.safeParse({ reason })
    if (!body.success) return setError(problemsOf(body.error.issues).reason ?? 'Write a short reason.')
    setBusy(true)
    setError('')
    try {
      await api(`${path}/decline`, planSchema, { body: body.data, method: 'POST' })
      await onDone()
      onClose()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} label="Send my answer" onPress={() => void send()} />} onClose={onClose} title="Say no to the plan">
      <Words style={{ color: k.sub }}>The trainer reads your reason, and can write another plan for you.</Words>
      <Field error={error} label="Why not?" maxLength={300} multiline onChangeText={setReason} placeholder="It has too many lessons" value={reason} />
    </Sheet>
  )
}
