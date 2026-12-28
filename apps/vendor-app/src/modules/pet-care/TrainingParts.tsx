import { useCallback } from 'react'
import { petTrialSchema, trainingVisitSchema } from '@shared/contracts/pet-care/training'
import type { PlanState } from '@shared/contracts/pet-care/training'
import type { PartnerBookingDto } from '@shared/contracts/pet-care/partner'
import { GraduationCap } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Failed, Heading, Loading, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { energyWords, showDay } from './model'

export const planWords: Record<PlanState, { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info' }> = {
  offered: { label: 'Waits for the owner', tone: 'warning' }, accepted: { label: 'Waits for the payment', tone: 'warning' }, active: { label: 'Going on', tone: 'info' },
  done: { label: 'Write the summary', tone: 'warning' }, finished: { label: 'Finished', tone: 'success' }, declined: { label: 'Owner said no', tone: 'neutral' },
  withdrawn: { label: 'Taken back', tone: 'neutral' }, expired: { label: 'Not answered', tone: 'neutral' }, cancelled: { label: 'Cancelled', tone: 'danger' },
}
export const lessonWords = (count: number) => `${count} lesson${count === 1 ? '' : 's'}`

const trialsSchema = z.array(petTrialSchema)
/** Read only, and only while the owner shares the health records. */
export function Trials({ at }: { at: string }) {
  const load = useCallback(() => api(at, trialsSchema), [at])
  const { data, error, reload } = useLoad(load)
  return (
    <>
      <Heading>Trial days in a daycare</Heading>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Text tone="muted">There was no trial day yet.</Text>}
      {data?.map((trial, i) => (
        <Box key={i}>
          <Strong>{trial.result === 'passed' ? 'Passed' : 'Not passed'}, {showDay(trial.day)}</Strong>
          <Text size="caption" tone="muted">{[trial.provider, trial.energy && energyWords[trial.energy]].filter(Boolean).join(' · ')}</Text>
          {trial.note ? <Text>{trial.note}</Text> : null}
        </Box>
      ))}
    </>
  )
}

/** On the page of an assessment or a lesson: the plan that comes after it, or that it belongs to. */
export function VisitPlan({ path, booking: { id, status, service, pet }, onWrite }: { path: string; booking: PartnerBookingDto; onWrite: () => void }) {
  const isOver = status === 'completed'
  const load = useCallback(() => api(`${path}/training/bookings/${id}`, trainingVisitSchema), [id, path])
  // Asked again when the visit ends.
  const { data, error, reload } = useLoad(load, 15_000)
  if (service.type === 'assessment' && !isOver) return null
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  if (service.type === 'lesson') return data.planId ? <Text tone="muted">This lesson belongs to a plan. You find its skills and homework in Training plans.</Text> : null
  return (
    <Box alert={!data.planId}>
      <Strong>{data.planId ? 'The plan is written' : `Now write the plan for ${pet.name}`}</Strong>
      {data.planId ? <Text tone="muted">You find it in Training plans.</Text> : <Button icon={GraduationCap} label="Write the plan" onPress={onWrite} />}
    </Box>
  )
}
