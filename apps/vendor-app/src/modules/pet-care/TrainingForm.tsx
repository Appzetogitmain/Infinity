import { useCallback, useEffect, useState } from 'react'
import { BackHandler } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { ownedServiceSchema } from '@shared/contracts/pet-care/partner'
import type { OwnedServiceDto } from '@shared/contracts/pet-care/partner'
import { changePlanSchema, kindPromise, noGuarantee, planSchema, writePlanSchema } from '@shared/contracts/pet-care/training'
import type { PlanDto } from '@shared/contracts/pet-care/training'
import { GraduationCap, Plus } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Text, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { inForm, toCount, toPaise } from './model'
import { Check } from './parts'
import { whyOf } from './why'

/** What a plan is written from: a finished assessment, or an earlier plan whose assessment still counts. */
type From = { assessmentId: string; pet: string }
type Props = { path: string; from: From; plan?: PlanDto | undefined; before?: PlanDto | undefined; onBack: () => void; onDone: (planId: string) => void }
const servicesSchema = z.array(ownedServiceSchema)

/** With `plan` it changes that plan. With `before` it begins with the words of an earlier one. */
export function PlanForm(props: Props) {
  const { path, onBack } = props
  const load = useCallback(() => api(`${path}/services`, servicesSchema), [path])
  const { data, error, reload } = useLoad(load)
  useEffect(() => {
    // The form is open on top of a page that would close too.
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
  const lessons = data?.filter(({ type, isActive }) => type === 'lesson' && isActive)
  if (!lessons?.length) {
    return (
      <Page onBack={onBack} title="Training plan">
        {lessons ? <Empty icon={GraduationCap}>First add a service of the kind Lesson in Services. It says how long one lesson is and where it takes place.</Empty> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </Page>
    )
  }
  return <Form {...props} lessons={lessons} />
}

function Form({ path, from, plan, before, lessons, onBack, onDone }: Props & { lessons: OwnedServiceDto[] }) {
  const old = plan ?? before
  const say = useSay()
  const [words, setWords] = useState({
    goals: old?.goals ?? '', method: old?.method ?? '', name: old?.name ?? '', ownerLessons: String(plan?.ownerLessons ?? 1), price: plan ? inForm(plan.pricePaise) : '',
    units: plan ? String(plan.units) : '', validDays: String(old?.validDays ?? 60),
  })
  const [lessonServiceId, setLesson] = useState(lessons.find(({ id }) => id === old?.lesson.id)?.id ?? lessons[0]!.id)
  const [skills, setSkills] = useState<string[]>(() => old?.skills.filter(({ state }) => plan || state !== 'done').map(({ name }) => name) ?? [])
  const [skill, setSkill] = useState('')
  const [isKind, setKind] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const problem = (key: string) => (errors[key] ? <Text size="caption" tone="danger">{errors[key]}</Text> : null)
  const field = (name: keyof typeof words, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input error={errors[name]} label={label} value={words[name]} {...more} onChangeText={(next) => setWords((now) => ({ ...now, [name]: next }))} />
  )
  const number = { keyboardType: 'number-pad', maxLength: 3 } as const
  const addSkill = () => {
    const name = skill.trim()
    if (name.length < 2) return setErrors({ skills: 'Enter the skill.' })
    if (skills.some((one) => one.toLowerCase() === name.toLowerCase())) return setErrors({ skills: 'This skill is there already.' })
    setErrors({})
    setSkills((now) => [...now, name])
    setSkill('')
  }
  const save = () =>
    run(async () => {
      if (skill.trim()) return setErrors({ skills: 'Tap "Add this skill" first, or empty the field.' })
      const states = new Map(plan?.skills.map(({ name, state }) => [name, state]))
      const [units, validDays, ownerLessons, pricePaise] = [toCount(words.units), toCount(words.validDays), toCount(words.ownerLessons), toPaise(words.price)]
      const wrong = {
        ...(units === undefined ? { units: 'Enter how many lessons.' } : {}), ...(validDays === undefined ? { validDays: 'Enter the days as a number.' } : {}),
        ...(ownerLessons === undefined ? { ownerLessons: 'Enter a number. 0 is possible.' } : {}), ...(pricePaise === undefined ? { price: 'Enter the price in rupees, such as 6000.' } : {}),
      }
      if (Object.keys(wrong).length) return setErrors(wrong)
      const body = {
        assessmentId: from.assessmentId, goals: words.goals, isKind, lessonServiceId, method: words.method, name: words.name, ownerLessons, pricePaise,
        skills: skills.map((name) => ({ name, state: states.get(name) ?? 'new' })), units, validDays,
      }
      const checked = (plan ? changePlanSchema : writePlanSchema).safeParse(body)
      if (!checked.success) {
        return setErrors(Object.fromEntries([...checked.error.issues].reverse().map(({ path: [key], message }) => [key === 'pricePaise' ? 'price' : String(key), message])))
      }
      try {
        const saved = await api(`${path}/training/plans${plan ? `/${plan.id}` : ''}`, planSchema, { body: checked.data, method: plan ? 'PUT' : 'POST' })
        say('The owner can read the plan now.', 'success')
        onDone(saved.id)
      } catch (e) {
        const { pricePaise: price, ...others } = e instanceof ApiRequestError ? (e.fieldErrors ?? {}) : {}
        setErrors({ ...others, ...(price ? { price } : {}), all: whyOf(e) })
      }
    })
  return (
    <Page onBack={onBack} title={`Plan for ${from.pet}`}>
      <Text tone="muted">The owner reads all of this and says yes or no. {noGuarantee}</Text>
      {field('name', 'Name of the plan', { maxLength: 80, placeholder: 'Walking on a leash' })}
      {field('goals', 'What you want to reach', { maxLength: 1500, multiline: true })}

      <Heading>Lessons and price</Heading>
      {lessons.length > 1 && <Choices label="Which lesson" onPress={setLesson} options={lessons.map(({ id, name }) => [id, name] as const)} value={lessonServiceId} />}
      {problem('lessonServiceId')}
      <Row>
        <Fill>{field('units', 'Lessons', number)}</Fill>
        <Fill>{field('validDays', 'Valid for days', number)}</Fill>
      </Row>
      {field('price', 'Price of all lessons (₹)', { keyboardType: 'decimal-pad', maxLength: 8 })}
      <Text size="caption" tone="muted">Nothing is added later, also not for the way to the owner. The days begin with the payment.</Text>
      {field('ownerLessons', 'Lessons the owner must come to', number)}

      <Heading>Skills to learn</Heading>
      <Box>
        {skills.length === 0 && <Text tone="muted">Such as Sit, Come back, or Walk next to me.</Text>}
        {skills.map((name) => (
          <Row key={name}>
            <Fill><Text>{name}</Text></Fill>
            <Link danger label={`Remove ${name}`} onPress={() => setSkills((now) => now.filter((one) => one !== name))} />
          </Row>
        ))}
        <Input label="Skill" maxLength={80} onChangeText={setSkill} value={skill} />
        {problem('skills')}
        <Button icon={Plus} label="Add this skill" onPress={addSkill} tone="soft" />
      </Box>

      <Heading>How you work</Heading>
      {field('method', 'Your method, in simple words', { maxLength: 1500, multiline: true })}
      <Box>
        <Check label={`I promise: ${kindPromise}`} onChange={setKind} value={isKind} />
        {problem('isKind')}
        <Text size="caption" tone="muted">The owner sees this promise. After a report about cruel treatment you get no new bookings until our team has looked at it.</Text>
      </Box>
      {problem('all')}
      <Button busy={busy} label={plan ? 'Save and send again' : 'Send to the owner'} onPress={() => void save()} />
    </Page>
  )
}
