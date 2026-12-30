import { useCallback } from 'react'
import { callSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto } from '@shared/contracts/healthcare'
import { CallRoom } from '@shared/mobile-ui/CallRoom'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { Failed, Header, Loading } from './parts'
import { useHealthcare } from './store'

/** The call of an online consultation. The server gives a key that opens only this call. */
export function CallPage({ appointment: { id, title } }: { appointment: AppointmentDto }) {
  const { back } = useHealthcare()
  const { data, error, reload } = useLoad(useCallback(() => api(`/healthcare/appointments/${id}/call`, callSchema, { method: 'POST' }), [id]))
  if (data) return <CallRoom call={data} onLeave={back} title={title} waitingFor="the doctor" />
  return <><Header onBack={back} title={title} />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
}
