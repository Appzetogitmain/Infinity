import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { assessmentSchema, openPlanStates, planSchema } from '@shared/contracts/pet-care/training'
import type { AssessmentDto, PlanDto } from '@shared/contracts/pet-care/training'
import type { Address } from '@shared/contracts/addresses'
import type { PetDto } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { Cover } from './Cover'
import { Booking } from './Booking'
import { Find } from './Find'
import { Book, BookForm, Provider } from './Provider'
import { Plan } from './TrainingPlan'
import { lessonWords, planWords, usePlan } from './TrainingParts'
import type { FeatureProps } from './features'
import { bookingWords, showTime } from './model'
import { Body, Btn, Failed, Header, Loading, Notice, Press, SectionHead, StatusPill, Words, box, icons, text } from './parts'

type Route = { name: 'find' } | { name: 'provider'; id: string } | { name: 'booking' | 'plan' | 'lesson'; id: string } | { name: 'book'; id: string; serviceId: string }

const plansSchema = z.array(planSchema)
const assessmentsSchema = z.array(assessmentSchema)
const fetchAll = async () => {
  const [plans, assessments] = await Promise.all([api('/pet-care/training/plans', plansSchema), api('/pet-care/training/assessments', assessmentsSchema)])
  return { assessments, plans }
}

/** Training: an assessment, a plan the owner says yes to, its lessons, and what was learned. */
export function TrainingPages({ user, pets, pet, onPetId, onPet, onAddPet, near, address, onAddress, startId, onBack, onChanged }: FeatureProps) {
  const { pages, open, back, reset } = usePages<Route>()
  const all = useLoad(fetchAll, 15_000)
  const [bookedPetId, setBookedPetId] = useState('')
  const refresh = () => Promise.all([all.reload(), onChanged()])
  const booked = async (id: string) => {
    await refresh()
    reset({ id, name: 'booking' })
  }
  const openPlan = (id: string) => open({ id, name: 'plan' })
  const planPage = (id: string, goBack: () => void) => (
    <Plan id={id} onBack={goBack} onBook={() => open({ id, name: 'lesson' })} onChanged={refresh} onFind={() => open({ name: 'find' })} onLesson={(lessonId) => open({ id: lessonId, name: 'booking' })} user={user} />
  )
  /** The trainer that is opened from a booking is for the pet of that booking. */
  const shownPet = pets.find(({ id }) => id === bookedPetId) ?? pet
  const show = (page: Route) => {
    if (page.name === 'plan') return planPage(page.id, back)
    if (page.name === 'lesson') return <BookLesson address={address} id={page.id} onAddress={onAddress} onBack={back} onDone={booked} onPet={onPet} pets={pets} user={user} />
    if (page.name === 'booking') {
      return (
        <Booking
          id={page.id}
          onAgain={(id) => {
            const before = all.data?.assessments.find((one) => one.id === page.id)?.pet ?? all.data?.plans.find((one) => one.assessment.id === page.id || one.lessons.some((lesson) => lesson.id === page.id))?.pet
            setBookedPetId(before?.id ?? '')
            open({ id, name: 'provider' })
          }}
          onBack={back}
          onChanged={refresh}
          onPlan={openPlan}
          user={user}
        />
      )
    }
    if (page.name === 'find') {
      return <Find near={near} onBack={back} onOpen={(id) => {
        setBookedPetId('')
        open({ id, name: 'provider' })
      }} onPetId={onPetId} petId={pet?.id} pets={pets} work="training" />
    }
    if (page.name === 'provider') return <Provider id={page.id} onBack={back} onBook={(serviceId) => (shownPet ? open({ id: page.id, name: 'book', serviceId }) : onAddPet())} pet={shownPet} />
    if (page.name !== 'book' || !shownPet) return null
    return <Book address={address} id={page.id} onAddress={onAddress} onBack={back} onDone={booked} onPet={() => onPet(shownPet.id)} pet={shownPet} serviceId={page.serviceId} user={user} />
  }
  return (
    <Stack
      back={back}
      first={() => startId ? planPage(startId, onBack) : <MyTraining all={all} onBack={onBack} onBooking={(id) => open({ id, name: 'booking' })} onFind={() => open({ name: 'find' })} onPlan={openPlan} />}
      onClose={onBack}
      pages={pages}
      show={(page) => <View style={box.page}>{show(page)}</View>}
    />
  )
}

type All = { data: { plans: PlanDto[]; assessments: AssessmentDto[] } | undefined; error: string | undefined; reload: () => Promise<unknown> }
const steps = [
  ['The assessment', 'A trainer meets you and your pet, and looks at what it does.'],
  ['The plan', 'The trainer writes what to learn, how it is taught, how many lessons it takes and the price. You say yes or no.'],
  ['The lessons', 'You book them one by one, practise at home, and see what your pet has learned.'],
] as const

function MyTraining({ all: { data, error, reload }, onBack, onFind, onPlan, onBooking }: {
  all: All; onBack: () => void; onFind: () => void; onPlan: (id: string) => void; onBooking: (id: string) => void
}) {
  const now = data?.plans.filter(({ state }) => openPlanStates.includes(state)) ?? []
  const past = data?.plans.filter(({ state }) => !openPlanStates.includes(state)) ?? []
  const visits = data?.assessments ?? []
  return (
    <>
      <Header onBack={onBack} title="Training" />
      <Body>
        <Cover about="An assessment first, then a plan with lessons and homework" picture="training" title="Good habits, step by step" />
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {now.map((plan) => <PlanRow key={plan.id} onPress={() => onPlan(plan.id)} plan={plan} />)}
        {visits.length > 0 && <SectionHead title="Assessments" />}
        {visits.map((visit) => <Visit key={visit.id} onPress={() => onBooking(visit.id)} visit={visit} />)}
        <View style={box.card}>
          <Words style={text.strong}>How it works</Words>
          {steps.map(([title, about], i) => <View key={title}><Words style={text.strong}>{i + 1}. {title}</Words><Words>{about}</Words></View>)}
        </View>
        <Btn label="Book an assessment" onPress={onFind} />
        {data && !now.length && !past.length && !visits.length && <Notice body="Your plans show here after the first assessment." icon={icons.star} title="No training yet" />}
        {past.length > 0 && <SectionHead title="Earlier plans" />}
        {past.map((plan) => <PlanRow key={plan.id} onPress={() => onPlan(plan.id)} plan={plan} />)}
      </Body>
    </>
  )
}

function Visit({ visit: { status, pet, provider, startsAt }, onPress }: { visit: AssessmentDto; onPress: () => void }) {
  const { label, tone } = status === 'completed' ? { label: 'Plan is being written', tone: 'live' as const } : bookingWords[status]
  return (
    <Press accessibilityLabel={`Assessment of ${pet.name} by ${provider.name}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}><Words style={[text.strong, box.fill]}>{pet.name}, {showTime(startsAt)}</Words><StatusPill label={label} tone={tone} /></View>
      <Words>{provider.name}</Words>
    </Press>
  )
}

function PlanRow({ plan, onPress }: { plan: PlanDto; onPress: () => void }) {
  const { label, tone } = planWords[plan.state]
  const learned = plan.skills.filter(({ state }) => state === 'done').length
  return (
    <Press accessibilityLabel={`${plan.name} for ${plan.pet.name}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}><Words style={[text.strong, box.fill]}>{plan.name} for {plan.pet.name}</Words><StatusPill label={label} tone={tone} /></View>
      <Words>{plan.provider.name}</Words>
      {plan.state === 'offered' && <Words style={text.strong}>{lessonWords(plan.units)} for {rupees(plan.pricePaise)}</Words>}
      {plan.state === 'active' && plan.pack && <Words style={text.strong}>{plan.pack.left} of {lessonWords(plan.units)} left · {learned} of {plan.skills.length} skills learned</Words>}
    </Press>
  )
}

/** One lesson of a plan. It is paid already, so only the day and the time are chosen. */
function BookLesson({ id, pets, user, address, onAddress, onBack, onDone, onPet }: {
  id: string; pets: PetDto[]; user: User; address: Address | undefined; onAddress: () => void; onBack: () => void; onDone: (id: string) => Promise<void>; onPet: (id: string) => void
}) {
  const { data: plan, error, reload } = usePlan(id)
  const pet = pets.find((one) => one.id === plan?.pet.id)
  const retry = useCallback(() => void reload(), [reload])
  if (!plan) return <><Header onBack={onBack} title="Book a lesson" />{error ? <Failed error={error} onRetry={retry} /> : <Loading />}</>
  if (!pet || !plan.canBook || !plan.pack?.endsOn) {
    return <><Header onBack={onBack} title="Book a lesson" /><Notice action={{ label: 'Go back', onPress: onBack }} body="All lessons are booked or used, or the trainer takes no bookings right now." title="No lesson to book" /></>
  }
  return (
    <BookForm
      address={address} onAddress={onAddress} onBack={onBack} onDone={onDone} onPet={() => onPet(pet.id)} pet={pet} plan={{ endsOn: plan.pack.endsOn, packId: plan.pack.id }}
      providerId={plan.provider.id} providerName={plan.provider.name} service={plan.lesson} user={user}
    />
  )
}
