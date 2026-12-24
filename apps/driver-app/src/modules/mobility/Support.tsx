import { useCallback, useState } from 'react'
import { Linking, Share } from 'react-native'
import { z } from 'zod'
import { contactSchema, referralSchema, ticketSchema } from '@shared/contracts/mobility'
import { api } from '../../api'
import { showPhone } from '../../auth'
import { rupees, showDate } from '../../format'
import { Chip, Chips, Entry, Page, Problem, SmallButton, State, TextBox, Words, styles as shared } from '../../parts'
import { rules } from '../../rules'
import { Button, Card, Field, Label } from '../../ui'
import { useAction, useLoad } from '../../useLoad'
import { SosButton } from './Trip'
import { icons } from './icons'
import { useTaxi } from './store'

const root = '/mobility/driver'

/* ---------- Safety ---------- */

const contactsSchema = z.array(contactSchema)
const fetchContacts = () => api(`${root}/contacts`, contactsSchema)

export function Safety() {
  const { back, config } = useTaxi()
  const { data, error, reload } = useLoad(fetchContacts)
  const { busy, error: refused, run } = useAction()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const number = config?.emergencyNumber ?? '112'
  const add = () =>
    run(async () => {
      await api(`${root}/contacts`, contactsSchema, { body: { name, phone }, method: 'POST' })
      setName('')
      setPhone('')
      await reload()
    })
  const remove = (id: string) =>
    run(async () => {
      await api(`${root}/contacts/${id}`, contactsSchema, { method: 'DELETE' })
      await reload()
    })
  return (
    <Page onBack={back} subtitle="Help in an emergency" title="Safety">
      <Entry icon={icons.phone} onPress={() => void Linking.openURL(`tel:${number}`)} text="Opens the phone" title={`Call ${number}`} />
      <Card>
        <Words>Our team sees where you are. We can also call the people you trust.</Words>
        <SosButton rideId={null} />
      </Card>
      {!data && <State error={error} onRetry={() => void reload()} />}
      {data?.map((contact) => (
        <Entry icon={icons.remove} key={contact.id} onPress={() => void remove(contact.id)} text={`${showPhone(contact.phone)}. Tap to remove`} title={contact.name} />
      ))}
      <Card title="Add a person you trust">
        <Field label="Name" maxLength={60} onChangeText={setName} valid={name.trim().length > 1} value={name} />
        <Field keyboardType="phone-pad" label="Phone" onChangeText={(text) => setPhone(rules.phone.clean(text))} valid={phone.length === 10} value={showPhone(phone)} />
        <Problem text={refused} />
        <Button busy={busy} disabled={name.trim().length < 2 || phone.length !== 10} label="Save" onPress={() => void add()} />
      </Card>
    </Page>
  )
}

/* ---------- Help ---------- */

const ticketsSchema = z.array(ticketSchema)
const fetchTickets = () => api(`${root}/tickets`, ticketsSchema)
const ticketWords = { closed: 'Closed', in_progress: 'We answered', open: 'Waiting for our team' }

export function Help({ rideId = null }: { rideId?: string | null }) {
  const { back, config, open } = useTaxi()
  const { data, error, reload } = useLoad(fetchTickets)
  const { busy, error: refused, run } = useAction()
  const [category, setCategory] = useState('')
  const [text, setText] = useState('')
  const send = () =>
    run(async () => {
      const ticket = await api(`${root}/tickets`, ticketSchema, { body: { category, rideId, text }, method: 'POST' })
      setText('')
      setCategory('')
      await reload()
      open({ id: ticket.id, name: 'ticket' })
    })
  return (
    <Page onBack={back} subtitle={rideId ? 'About this trip' : 'Write to our team'} title="Help">
      <Card title="What is it about?">
        <Chips>
          {config?.ticketCategories.map((one) => (
            <Chip chosen={one === category} key={one} label={one} onPress={() => setCategory(one)} />
          ))}
        </Chips>
        <TextBox label="What happened?" maxLength={2000} onChangeText={setText} value={text} />
        <Problem text={refused} />
        <Button busy={busy} disabled={!category || text.trim().length < 5} label="Send to our team" onPress={() => void send()} />
      </Card>
      {!data && <State error={error} onRetry={() => void reload()} />}
      {data?.map((ticket) => (
        <Entry icon={icons.chat} key={ticket.id} onPress={() => open({ id: ticket.id, name: 'ticket' })} text={`${ticketWords[ticket.status]}. ${showDate(ticket.createdAt)}`} title={ticket.category} />
      ))}
    </Page>
  )
}

export function Ticket({ id }: { id: string }) {
  const { back } = useTaxi()
  const load = useCallback(async () => (await fetchTickets()).find((ticket) => ticket.id === id) ?? null, [id])
  const { data: ticket, error, reload } = useLoad(load, 20_000)
  const { busy, error: refused, run } = useAction()
  const [text, setText] = useState('')
  const send = () =>
    run(async () => {
      await api(`${root}/tickets/${id}/messages`, ticketSchema, { body: { text }, method: 'POST' })
      setText('')
      await reload()
    })
  return (
    <Page onBack={back} subtitle={ticket ? ticketWords[ticket.status] : undefined} title={ticket?.category ?? 'Help'}>
      {ticket === undefined && <State error={error} onRetry={() => void reload()} />}
      {ticket === null && <Words>This request is gone.</Words>}
      {ticket?.messages.map((message) => (
        <Card key={message.id}>
          <Label style={shared.muted}>
            {message.isStaff ? 'Our team' : 'You'}, {showDate(message.createdAt)}
          </Label>
          <Words>{message.text}</Words>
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

/* ---------- Invite ---------- */

const fetchReferral = () => api(`${root}/referral`, referralSchema)

export function Invite() {
  const { back } = useTaxi()
  const { data, error, reload } = useLoad(fetchReferral)
  const { busy, error: refused, run } = useAction()
  const [code, setCode] = useState('')
  const enter = () =>
    run(async () => {
      await api(`${root}/referral`, referralSchema, { body: { code }, method: 'POST' })
      await reload()
    })
  const message = data && `Drive with Infinity and use my code ${data.code}. You get ${rupees(data.invitedPaise)} after your first trips.`
  return (
    <Page onBack={back} subtitle="Bring another driver" title="Invite a driver">
      {!data && <State error={error} onRetry={() => void reload()} />}
      {data && !data.isEnabled && <Words>There are no rewards right now.</Words>}
      {data?.isEnabled && (
        <Card title="Your code">
          <Label selectable style={shared.big}>
            {data.code}
          </Label>
          <Words>
            Your friend gets {rupees(data.invitedPaise)} and you get {rupees(data.referrerPaise)} after {data.rides}{' '}
            {data.rides === 1 ? 'trip' : 'trips'} of your friend. {data.invited} invited, {data.rewarded} rewarded.
          </Words>
          <SmallButton icon={icons.send} label="Send my code" onPress={() => void Share.share({ message: message! }).catch(() => undefined)} />
        </Card>
      )}
      {data?.canUseCode && (
        <Card title="Did someone invite you?">
          <Field autoCapitalize="characters" label="Code" maxLength={12} onChangeText={(text) => setCode(text.toUpperCase().trim())} valid={code.length > 3} value={code} />
          <Problem text={refused} />
          <Button busy={busy} disabled={code.length < 4} label="Use this code" onPress={() => void enter()} />
        </Card>
      )}
    </Page>
  )
}
