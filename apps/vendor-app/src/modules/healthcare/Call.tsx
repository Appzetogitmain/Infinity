import { useCallback } from 'react'
import { callSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto } from '@shared/contracts/healthcare'
import { CallRoom } from '@shared/mobile-ui/CallRoom'
import { api } from '../../api'
import { Failed, Loading, Page } from '../../ui'
import { useLoad } from '../../useLoad'

/** The clinic's side of an online consultation. The server gives a key that opens only this call. */
export function CallPage({ one, onLeave }: { one: AppointmentDto; onLeave: () => void }) {
  const path = `/healthcare/partner/places/${one.place.id}/appointments/${one.id}/call`
  const { data, error, reload } = useLoad(useCallback(() => api(path, callSchema, { method: 'POST' }), [path]))
  const title = `${one.patient.name}, ${one.patient.age} years`
  if (data) return <CallRoom call={data} onLeave={onLeave} title={title} waitingFor="the patient" />
  return <Page onBack={onLeave} title={title}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
}
