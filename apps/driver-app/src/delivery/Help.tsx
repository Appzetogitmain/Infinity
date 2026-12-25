import { useCallback, useState } from 'react'
import { z } from 'zod'
import { supportTicketDetailSchema, supportTicketSchema } from '@shared/contracts/support'
import type { SupportStatus } from '@shared/contracts/support'
import { api } from '../api'
import { showDate } from '../format'
import { icons } from '../modules/mobility/icons'
import {
  Chip,
  Chips,
  Entry,
  Page,
  Problem,
  State,
  TextBox,
  Words,
  styles as shared,
} from '../parts'
import { Button, Card, Label } from '../ui'
import { useAction, useLoad } from '../useLoad'
import { names } from './model'
import type { DeliveryRoute } from './model'

/** Help with a delivery goes to the support of the whole platform, not to the taxi team's list. */
const root = '/support/tickets'
const listSchema = z.array(supportTicketSchema)
const fetchTickets = () => api(`${root}?kind=order_help`, listSchema)
const words: Record<SupportStatus, string> = {
  closed: 'Closed',
  in_progress: 'We answered',
  open: 'Waiting for our team',
  resolved: 'Solved',
}
const topics = [
  'Store delay',
  'Customer not answering',
  'Wrong address',
  'Payment',
  'Something else',
]

type About = Extract<DeliveryRoute, { name: 'deliveryHelp' }>['about']

export function DeliveryHelp({
  about,
  onBack,
  onOpen,
}: {
  about: About
  onBack: () => void
  onOpen: (route: DeliveryRoute) => void
}) {
  const { data, error, reload } = useLoad(fetchTickets)
  const { busy, error: refused, run } = useAction()
  const [topic, setTopic] = useState('')
  const [message, setMessage] = useState('')
  const send = () =>
    run(async () => {
      if (!about) return
      const body = {
        kind: 'order_help',
        message,
        module: about.business,
        orderId: about.id,
        subject: `${topic}: ${about.number}`,
        topic,
      }
      const ticket = await api(root, supportTicketDetailSchema, { body, method: 'POST' })
      setMessage('')
      setTopic('')
      await reload()
      onOpen({ id: ticket.id, name: 'deliveryTicket' })
    })
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      subtitle={
        about ? `${names[about.business].label} order ${about.number}` : 'About your deliveries'
      }
      title="Help"
    >
      {about && (
        <Card title="What is it about?">
          <Chips>
            {topics.map((one) => (
              <Chip chosen={one === topic} key={one} label={one} onPress={() => setTopic(one)} />
            ))}
          </Chips>
          <TextBox
            label="What happened? (at least 10 letters)"
            maxLength={2000}
            onChangeText={setMessage}
            value={message}
          />
          <Problem text={refused} />
          <Button
            busy={busy}
            disabled={!topic || message.trim().length < 10}
            label="Send to our team"
            onPress={() => void send()}
          />
        </Card>
      )}
      {!data && <State error={error} onRetry={() => void reload()} />}
      {!about && data?.length === 0 && (
        <Words>You have not asked for help with a delivery yet.</Words>
      )}
      {data?.map((ticket) => (
        <Entry
          icon={icons.chat}
          key={ticket.id}
          onPress={() => onOpen({ id: ticket.id, name: 'deliveryTicket' })}
          text={`${words[ticket.status]}. ${showDate(ticket.createdAt)}`}
          title={ticket.subject}
        />
      ))}
    </Page>
  )
}

export function DeliveryTicket({ id, onBack }: { id: string; onBack: () => void }) {
  const load = useCallback(() => api(`${root}/${id}`, supportTicketDetailSchema), [id])
  const { data: ticket, error, reload } = useLoad(load, 20_000)
  const { busy, error: refused, run } = useAction()
  const [text, setText] = useState('')
  const send = () =>
    run(async () => {
      await api(`${root}/${id}/messages`, supportTicketDetailSchema, {
        body: { body: text },
        method: 'POST',
      })
      setText('')
      await reload()
    })
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      subtitle={ticket ? words[ticket.status] : undefined}
      title={ticket?.subject ?? 'Help'}
    >
      {!ticket && <State error={error} onRetry={() => void reload()} />}
      {ticket?.messages.map((message) => (
        <Card key={message.id}>
          <Label style={shared.muted}>
            {message.authorKind === 'staff' ? 'Our team' : 'You'}, {showDate(message.createdAt)}
          </Label>
          <Words>{message.body}</Words>
        </Card>
      ))}
      {ticket && ticket.status !== 'closed' && (
        <Card>
          <TextBox label="Answer" maxLength={2000} onChangeText={setText} value={text} />
          <Problem text={refused} />
          <Button busy={busy} disabled={!text.trim()} label="Send" onPress={() => void send()} />
        </Card>
      )}
    </Page>
  )
}
