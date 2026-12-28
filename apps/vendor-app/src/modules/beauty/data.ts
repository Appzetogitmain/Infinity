import { useCallback, useMemo } from 'react'
import { appointmentSchema, chairSchema, ownedStaffSchema, saleSchema, serviceSchema } from '@shared/contracts/beauty'
import type { AppointmentDto } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../useLoad'
import { isWaiting } from './model'

export const visitList = z.array(appointmentSchema)
export const salonPath = (salonId: string) => `/beauty/partner/salons/${salonId}`

/** What the salon offers and who works there. Loaded once and again after each change. */
export function useSetup(salonId: string) {
  const load = useCallback(async () => {
    const base = salonPath(salonId)
    const [services, staff, chairs] = await Promise.all([
      api(`${base}/services`, z.array(serviceSchema)),
      api(`${base}/staff`, z.array(ownedStaffSchema)),
      api(`${base}/chairs`, z.array(chairSchema)),
    ])
    return { chairs, services, staff }
  }, [salonId])
  return useLoad(load, 0, `beauty-setup-${salonId}`)
}
export type Setup = NonNullable<ReturnType<typeof useSetup>['data']>

/** Bookings the salon has to answer. Asked often, whichever page is open, so a new one always rings. */
export function useWaiting(salonId: string) {
  const load = useCallback(async () => {
    const [asked, moved] = await Promise.all([
      api(`${salonPath(salonId)}/visits?status=requested`, visitList),
      api(`${salonPath(salonId)}/visits?status=rescheduled`, visitList),
    ])
    return [...asked, ...moved].filter(isWaiting)
  }, [salonId])
  return useLoad(load, 10_000)
}

export const saleList = z.array(saleSchema)
/** Products that wait to be packed. */
export function useToPack(salonId: string) {
  const load = useCallback(() => api(`${salonPath(salonId)}/sales?kind=product&status=placed`, saleList), [salonId])
  return useLoad(load, 30_000)
}

/** The visits of one day, from the morning on. */
export function useDay(salonId: string, date: string) {
  const load = useCallback(() => api(`${salonPath(salonId)}/visits?date=${date}&limit=200`, visitList), [salonId, date])
  const { data, ...state } = useLoad(load, 20_000)
  // While another day loads, the old one must not look like it.
  const visits = useMemo<AppointmentDto[] | undefined>(() => (state.isLoading ? undefined : data), [data, state.isLoading])
  return { ...state, visits }
}
