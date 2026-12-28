import { useState } from 'react'
import { finalSummarySchema, homeworkInputSchema, kindPromise, openPlanStates, planSchema, skillStateNames, skillStates, skillsSchema } from '@shared/contracts/pet-care/training'
import type { PlanDto, SkillState } from '@shared/contracts/pet-care/training'
import { Pencil, Phone, Plus } from 'lucide-react-native'
import { Linking } from 'react-native'
import { api } from '../../api'
import { Box, Button, Choices, Fill, Heading, Input, Link, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { useBusy } from '../../useLoad'
import { lessonWords, planWords, Trials } from './TrainingParts'
import { bookingWords, rupees, showDay, showTime, toneOf } from './model'
import { Check, Line, PhotoField, Photos, WordsSheet } from './parts'
import { whyOf } from './why'

type Homework = PlanDto['homework'][number]
type Open = { name: 'withdraw' | 'skills' | 'summary' | 'trials' | 'add' } | { name: 'homework' | 'remove'; homework: Homework }
const skillOptions = skillStates.map((state) => [state, skillStateNames[state]] as const)
const skillTones = { new: 'neutral', practising: 'info', done: 'success' } as const
type Method = 'POST' | 'PUT' | 'DELETE'

/** One plan as its trainer sees it. */
export function PlanPage({ path, plan, onBack, onEdit, onNext, onChanged }: { path: string; plan: PlanDto; onBack: () => void; onEdit: () => void; onNext: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/training/plans/${plan.id}`
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const close = () => setOpen(undefined)
  /** Throws when the server refuses, so a sheet can show why. */
  const send = async (step: string, method: Method, body?: object) => {
    await api(`${at}/${step}`, planSchema, { method, ...(body ? { body } : {}) })
    await onChanged()
  }
  const { state, pack, pet, customer, skills } = plan
  const isRunning = state === 'active' || state === 'done'
  const mayWriteNext = plan.canContinue || (!openPlanStates.includes(state) && plan.hasAskedToContinue)
  return (
    <Page
      onBack={onBack}
      overlay={
        open?.name === 'withdraw' ? <WordsSheet about="The owner reads this. You can write another plan after it." button="Take it back" danger label="Why?" onClose={close} onSend={(reason) => send('withdraw', 'POST', { reason })} title="Take the plan back?" />
        : open?.name === 'skills' ? <SkillsSheet onClose={close} onSend={(body) => send('skills', 'PUT', body)} skills={skills} />
        : open?.name === 'summary' ? <SummarySheet onClose={close} onSend={(body) => send('finish', 'POST', body)} pet={pet.name} />
        : open?.name === 'trials' ? <Sheet onClose={close} title={`${pet.name} in a daycare`}><Text size="caption" tone="muted">The owner shared this with you. Each look is written down.</Text><Trials at={`${at}/trials`} /></Sheet>
        : open?.name === 'add' ? <HomeworkSheet onClose={close} onSend={(body) => send('homework', 'POST', body)} />
        : open?.name === 'homework' ? <HomeworkSheet homework={open.homework} onClose={close} onSend={(body) => send(`homework/${open.homework.id}`, 'PUT', body)} />
        : open?.name === 'remove' ? (
          <Sheet onClose={close} title="Remove this homework?">
            <Text tone="muted">The owner does not see it any more.</Text>
            <Button busy={busy} label="Remove" onPress={() => void run(() => send(`homework/${open.homework.id}`, 'DELETE').catch((e: unknown) => say(whyOf(e))).then(close))} tone="danger" />
          </Sheet>
        ) : undefined
      }
      title={plan.name}
    >
      <Box alert={state === 'done'}>
        <Row><Fill><Strong>{pet.name}, {customer.name || 'Customer'}</Strong></Fill><Tag {...planWords[state]} /></Row>
        {state === 'offered' && plan.answerBy && <Text tone="muted">The owner answers before {showTime(plan.answerBy)}.</Text>}
        {state === 'accepted' && <Text tone="muted">The owner said yes. The lessons can be booked after the payment.</Text>}
        {plan.reason ? <Text>{plan.reason}</Text> : null}
        <Line name="Price of all lessons" value={rupees(plan.pricePaise)} />
        <Line name="Lessons" value={pack && state === 'active' ? `${pack.left} of ${plan.units} left` : String(plan.units)} />
        {pack && state === 'active' && pack.booked > 0 && <Line name="Booked" value={lessonWords(pack.booked)} />}
        {pack?.endsOn ? <Line name="Last day" value={showDay(pack.endsOn)} /> : <Line name="Valid" value={`${plan.validDays} days from the payment`} />}
        {plan.missed > 0 && <Line name="Missed and used up" value={lessonWords(plan.missed)} />}
        <Line name="Lessons the owner came to" value={`${plan.ownerCame}, at least ${plan.ownerLessons} needed`} />
        {state === 'done' && <><Text>The lessons are over. Write how it went, and what the owner should go on with.</Text><Button label="Write the summary" onPress={() => setOpen({ name: 'summary' })} /></>}
        {state === 'offered' && <Button icon={Pencil} label="Change the plan" onPress={onEdit} tone="soft" />}
        {state === 'offered' && <Button label="Take the plan back" onPress={() => setOpen({ name: 'withdraw' })} tone="danger" />}
        {customer.phone ? <Button icon={Phone} label={`Call ${customer.phone}`} onPress={() => void Linking.openURL(`tel:+91${customer.phone}`).catch(() => say('This phone cannot make calls.'))} tone="soft" /> : null}
      </Box>
      {mayWriteNext && (
        <Box alert={plan.hasAskedToContinue}>
          <Strong>{plan.hasAskedToContinue ? 'The owner asks for a new plan' : 'Go on with a new plan'}</Strong>
          <Text tone="muted">The assessment of {showDay(plan.assessment.day)} counts for 12 months.</Text>
          <Button label="Write a new plan" onPress={onNext} />
        </Box>
      )}
      {plan.summary ? <><Heading>Your summary</Heading><Box><Text>{plan.summary}</Text></Box></> : null}

      <Heading>Skills</Heading>
      <Box>
        {skills.map((skill) => <Row key={skill.id}><Fill><Text>{skill.name}</Text></Fill><Tag label={skillStateNames[skill.state]} tone={skillTones[skill.state]} /></Row>)}
        {isRunning && <Button icon={Pencil} label="Change the skills" onPress={() => setOpen({ name: 'skills' })} tone="soft" />}
      </Box>

      {(isRunning || plan.homework.length > 0) && <Heading>Homework</Heading>}
      {plan.homework.map((homework) => (
        <Box key={homework.id}>
          <Row><Fill><Text>{homework.text}</Text></Fill>{homework.doneAt && <Tag label="Done" tone="success" />}</Row>
          <Photos photos={homework.photos} />
          {homework.videoUrl ? <Link label="Open the video" onPress={() => void Linking.openURL(homework.videoUrl).catch(() => say('This phone cannot open it.'))} /> : null}
          {isRunning && <Row><Link label="Change" onPress={() => setOpen({ homework, name: 'homework' })} /><Link danger label="Remove" onPress={() => setOpen({ homework, name: 'remove' })} /></Row>}
        </Box>
      ))}
      {isRunning && <Button icon={Plus} label="Add homework" onPress={() => setOpen({ name: 'add' })} tone="soft" />}

      {plan.lessons.length > 0 && <Heading>Lessons</Heading>}
      {plan.lessons.map((lesson) => (
        <Box key={lesson.id}>
          <Row><Fill><Strong>{showTime(lesson.startsAt)}</Strong></Fill><Tag label={bookingWords[lesson.status]} tone={toneOf(lesson.status)} /></Row>
          {isRunning && ['in_service', 'completed'].includes(lesson.status) ? (
            <Check label="The owner was there" onChange={(ownerCame) => void run(() => send(`lessons/${lesson.id}`, 'PUT', { ownerCame }).catch((e: unknown) => say(whyOf(e))))} value={lesson.ownerCame} />
          ) : lesson.ownerCame ? <Text size="caption" tone="muted">The owner was there</Text> : null}
        </Box>
      ))}

      <Heading>What the owner reads</Heading>
      <Box>
        <Strong>Goals</Strong><Text>{plan.goals}</Text>
        <Strong>Method</Strong><Text>{plan.method}</Text>
        <Text size="caption" tone="muted">You promised: {kindPromise}</Text>
      </Box>
      {plan.canReadTrials && <Button label="See the trial days in a daycare" onPress={() => setOpen({ name: 'trials' })} tone="soft" />}
    </Page>
  )
}

type SheetProps = { onClose: () => void; onSend: (body: object) => Promise<unknown> }
/** Sends what a sheet has checked, and keeps why it was refused. */
function useSheet({ onClose, onSend }: SheetProps) {
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  type Checked = { success: true; data: object } | { success: false; error: { issues: { message: string }[] } }
  const save = (checked: Checked) =>
    void run(async () => {
      if (!checked.success) return setError(checked.error.issues[0]?.message ?? 'Please check it again.')
      setError('')
      try {
        await onSend(checked.data)
        onClose()
      } catch (e) {
        setError(whyOf(e))
      }
    })
  return { busy, problem: error ? <Text tone="danger">{error}</Text> : null, save }
}

function SkillsSheet({ skills: saved, ...props }: SheetProps & { skills: PlanDto['skills'] }) {
  const [skills, setSkills] = useState<{ name: string; state: SkillState }[]>(() => saved.map(({ name, state }) => ({ name, state })))
  const [name, setName] = useState('')
  const { busy, problem, save } = useSheet(props)
  const all = name.trim() ? [...skills, { name, state: 'new' as const }] : skills
  return (
    <Sheet onClose={props.onClose} title="Skills">
      {skills.map((skill) => (
        <Box key={skill.name}>
          <Row><Fill><Strong>{skill.name}</Strong></Fill><Link danger label="Remove" onPress={() => setSkills((now) => now.filter((one) => one.name !== skill.name))} /></Row>
          <Choices label={skill.name} onPress={(state) => setSkills((now) => now.map((one) => (one.name === skill.name ? { ...one, state } : one)))} options={skillOptions} value={skill.state} />
        </Box>
      ))}
      <Input label="A new skill (optional)" maxLength={80} onChangeText={setName} value={name} />
      {problem}
      <Button busy={busy} label="Save" onPress={() => save(skillsSchema.safeParse({ skills: all }))} />
    </Sheet>
  )
}

function HomeworkSheet({ homework, ...props }: SheetProps & { homework?: Homework }) {
  const [words, setWords] = useState(homework?.text ?? '')
  const [videoUrl, setVideo] = useState(homework?.videoUrl ?? '')
  const [photos, setPhotos] = useState<string[]>(homework?.photos ?? [])
  const { busy, problem, save } = useSheet(props)
  return (
    <Sheet onClose={props.onClose} title={homework ? 'Change the homework' : 'New homework'}>
      <Input label="What to practise, and how often" maxLength={1500} multiline onChangeText={setWords} value={words} />
      <Input autoCapitalize="none" keyboardType="url" label="Link to a video (optional)" maxLength={500} onChangeText={setVideo} placeholder="https://" value={videoUrl} />
      <PhotoField label="Photos (optional)" onChange={setPhotos} photos={photos} />
      {problem}
      <Button busy={busy} label="Save" onPress={() => save(homeworkInputSchema.safeParse({ photos, text: words, videoUrl: videoUrl.trim() }))} />
    </Sheet>
  )
}

function SummarySheet({ pet, ...props }: SheetProps & { pet: string }) {
  const [summary, setSummary] = useState('')
  const { busy, problem, save } = useSheet(props)
  return (
    <Sheet onClose={props.onClose} title={`How it went with ${pet}`}>
      <Text tone="muted">The owner reads this. After it the plan is finished and cannot be changed.</Text>
      <Input label="What was learned, and what to go on with" maxLength={3000} multiline onChangeText={setSummary} value={summary} />
      {problem}
      <Button busy={busy} label="Finish the plan" onPress={() => save(finalSummarySchema.safeParse({ summary }))} />
    </Sheet>
  )
}
