import { useCallback, useState } from 'react'
import { assessmentSchema, planSchema } from '@shared/contracts/pet-care/training'
import type { AssessmentDto, PlanDto, PlanState } from '@shared/contracts/pet-care/training'
import { GraduationCap } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Loading, Page, Row, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { PlanForm } from './TrainingForm'
import { lessonWords, planWords } from './TrainingParts'
import { PlanPage } from './TrainingPlan'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { rupees, showDay, showTime } from './model'

const plansSchema = z.array(planSchema)
const assessmentsSchema = z.array(assessmentSchema)
/** `id` is a plan, or a finished assessment that has none yet. */
type Route = { name: 'list' } | { name: 'open'; id: string } | { name: 'edit'; plan: PlanDto } | { name: 'next'; before: PlanDto }

/** The plans of a trainer: to write, going on, and to end with a summary. */
export function TrainingWork({ path, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'open' } : { name: 'list' }, onBack)
  // Saving a new plan shows it in the place of its form.
  const [written, setWritten] = useState<Record<string, string>>({})
  const load = useCallback(async () => {
    const [plans, assessments] = await Promise.all([api(`${path}/training/plans`, plansSchema), api(`${path}/training/assessments`, assessmentsSchema)])
    return { assessments, plans }
  }, [path])
  const { data, error, reload } = useLoad(load, 20_000)
  const refresh = useCallback(() => Promise.all([reload(), onChanged()]), [onChanged, reload])
  const wrote = (from: string) => (planId: string) => {
    setWritten((now) => ({ ...now, [from]: planId }))
    void refresh()
  }

  if (page.name === 'edit') return <PlanForm from={{ assessmentId: page.plan.assessment.id, pet: page.plan.pet.name }} onBack={back} onDone={() => void refresh().then(back)} path={path} plan={page.plan} />
  const from = page.name === 'open' ? page.id : page.name === 'next' ? page.before.id : ''
  const planId = written[from]
  if (page.name === 'next' && !planId) {
    return <PlanForm before={page.before} from={{ assessmentId: page.before.assessment.id, pet: page.before.pet.name }} onBack={back} onDone={wrote(from)} path={path} />
  }
  if (page.name !== 'list') {
    const visit = planId ? undefined : data?.assessments.find(({ id }) => id === from)
    if (visit) return <PlanForm from={{ assessmentId: visit.id, pet: visit.pet.name }} onBack={back} onDone={wrote(from)} path={path} />
    const plan = data?.plans.find(({ id }) => id === (planId ?? from)) ?? data?.plans.find(({ assessment }) => assessment.id === from)
    if (plan) return <PlanPage key={plan.id} onBack={back} onChanged={refresh} onEdit={() => open({ name: 'edit', plan })} onNext={() => open({ before: plan, name: 'next' })} path={path} plan={plan} />
    return <Page onBack={back} title="Training plan">{error ? <Failed error={error} onRetry={() => void reload()} /> : data && !planId ? <Empty icon={GraduationCap}>This plan is not in your list.</Empty> : <Loading />}</Page>
  }
  return <Plans assessments={data?.assessments} error={error} onBack={back} onOpen={(id) => open({ id, name: 'open' })} onRefresh={reload} plans={data?.plans} />
}

const groups = {
  now: ['active', 'done'], waiting: ['offered', 'accepted'], past: ['finished', 'declined', 'withdrawn', 'expired', 'cancelled'],
} as const satisfies Record<string, readonly PlanState[]>
const emptyWords = { now: 'Plans that owners have paid show here.', past: 'Plans that ended show here.', waiting: 'No plan waits for an owner.' }

function Plans({ plans, assessments, error, onBack, onOpen, onRefresh }: {
  plans: PlanDto[] | undefined; assessments: AssessmentDto[] | undefined; error: string | undefined; onBack: () => void; onOpen: (id: string) => void; onRefresh: () => Promise<void>
}) {
  const [show, setShow] = useState<keyof typeof groups>('now')
  const states: readonly PlanState[] = groups[show]
  const shown = plans?.filter(({ state }) => states.includes(state))
  return (
    <Page onBack={onBack} onRefresh={onRefresh} title="Training plans">
      {assessments && assessments.length > 0 && <Heading>Plans to write</Heading>}
      {assessments?.map((visit) => (
        <Box alert key={visit.id}>
          <Strong>{visit.pet.name}, {visit.customerName || 'Customer'}</Strong>
          <Text size="caption" tone="muted">Assessment: {showTime(visit.startsAt)}</Text>
          <Button icon={GraduationCap} label={`Write the plan for ${visit.pet.name}`} onPress={() => onOpen(visit.id)} />
        </Box>
      ))}
      <Heading>Your plans</Heading>
      <Choices label="Show" onPress={setShow} options={[['now', 'Going on'], ['waiting', 'With the owner'], ['past', 'Ended']] as const} value={show} />
      {!shown && (error ? <Failed error={error} onRetry={() => void onRefresh()} /> : <Loading />)}
      {shown?.length === 0 && <Empty icon={GraduationCap}>{emptyWords[show]}</Empty>}
      {shown?.map((plan) => (
        <Box key={plan.id} onPress={() => onOpen(plan.id)}>
          <Row><Fill><Strong>{plan.name} for {plan.pet.name}</Strong></Fill><Tag {...planWords[plan.state]} /></Row>
          <Text>{plan.customer.name || 'Customer'}</Text>
          <Text size="caption" tone="muted">
            {plan.state === 'active' && plan.pack ? `${plan.pack.left} of ${lessonWords(plan.units)} left${plan.pack.endsOn ? `, until ${showDay(plan.pack.endsOn)}` : ''}` : `${lessonWords(plan.units)}, ${rupees(plan.pricePaise)}`}
          </Text>
          {plan.hasAskedToContinue && <Text tone="danger">The owner asks for a new plan.</Text>}
        </Box>
      ))}
    </Page>
  )
}
