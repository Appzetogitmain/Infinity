import { useCallback } from 'react'
import { chatSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto, ChatInput } from '@shared/contracts/healthcare'
import { ChatRoom } from '@shared/mobile-ui/ChatRoom'
import { api } from '../../api'
import { Failed, Loading, Page } from '../../ui'
import { useLoad } from '../../useLoad'
import { accent } from './parts'

/** The clinic's side of a chat consultation. */
export function ChatPage({ one, onLeave }: { one: AppointmentDto; onLeave: () => void }) {
  const path = `/healthcare/partner/places/${one.place.id}/appointments/${one.id}/messages`
  const { data, error, reload } = useLoad(useCallback(() => api(path, chatSchema), [path]), 4000)
  const send = async (body: ChatInput) => {
    await api(path, chatSchema, { body, method: 'POST' })
    await reload()
  }
  const title = `${one.patient.name}, ${one.patient.age} years`
  if (data) return <ChatRoom accent={accent} chat={data} onLeave={onLeave} onSend={send} title={title} waitingFor="the patient" />
  return <Page onBack={onLeave} title={title}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
}
