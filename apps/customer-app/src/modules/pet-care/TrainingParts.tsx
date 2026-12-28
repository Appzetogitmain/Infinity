import { useCallback } from 'react'
import { planSchema } from '@shared/contracts/pet-care/training'
import type { PlanState } from '@shared/contracts/pet-care/training'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'

export const planWords: Record<PlanState, { label: string; tone: 'live' | 'done' | 'off' }> = {
  offered: { label: 'Please answer', tone: 'live' }, accepted: { label: 'Please pay', tone: 'live' }, active: { label: 'Going on', tone: 'live' }, done: { label: 'Lessons are over', tone: 'done' },
  finished: { label: 'Finished', tone: 'done' }, declined: { label: 'You said no', tone: 'off' }, withdrawn: { label: 'Taken back', tone: 'off' }, expired: { label: 'Not answered', tone: 'off' },
  cancelled: { label: 'Cancelled', tone: 'off' },
}
export const lessonWords = (count: number) => `${count} lesson${count === 1 ? '' : 's'}`
export function usePlan(id: string, repeat = 0) {
  const load = useCallback(() => api(`/pet-care/training/plans/${id}`, planSchema), [id])
  return useLoad(load, repeat)
}
