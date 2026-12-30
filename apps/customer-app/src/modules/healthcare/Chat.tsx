import { useCallback } from 'react'
import { chatSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto, ChatInput } from '@shared/contracts/healthcare'
import { ChatRoom } from '@shared/mobile-ui/ChatRoom'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { Failed, Header, Loading, color } from './parts'
import { useHealthcare } from './store'

/** The chat of an online consultation. It can still be read afterwards. */
export function ChatPage({ appointment: { id, title } }: { appointment: AppointmentDto }) {
  const { back } = useHealthcare()
  const path = `/healthcare/appointments/${id}/messages`
  const { data, error, reload } = useLoad(useCallback(() => api(path, chatSchema), [path]), 4000)
  const send = async (body: ChatInput) => {
    await api(path, chatSchema, { body, method: 'POST' })
    await reload()
  }
  if (data) return <ChatRoom accent={color.brand} chat={data} onLeave={back} onSend={send} title={title} waitingFor="the doctor" />
  return <><Header onBack={back} title={title} />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
}
