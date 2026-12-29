import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Share, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { contactSchema, referralSchema, ticketSchema } from '@shared/contracts/mobility'
import { walletSchema } from '@shared/contracts/payments'
import { api } from '../../api'
import { showPhone, toPhone } from '../../auth'
import { Button, Label, color, themed } from '../../ui'
import { rupees, showDate, toPaise } from './model'
import { Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Row, Words, box, icons, text } from './parts'
import { addMoney } from './pay'
import { useTaxi } from './store'
import { useAction, useLoad } from './useLoad'

function Scroll({ title, children }: { title: string; children: ReactNode }) {
  const { back } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <Header onBack={back} title={title} />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

/* ---------- Wallet ---------- */

const entryNames: Record<string, string> = {
  adjustment: 'Changed by our team',
  payment: 'Paid',
  referral: 'Reward for an invitation',
  refund: 'Money back',
  cashback: 'Cashback',
  topup: 'Money added',
}
const fetchWallet = () => api('/wallet', walletSchema)

export function Wallet() {
  const { user } = useTaxi()
  const { data, error, reload } = useLoad(fetchWallet)
  const { busy, error: refused, run } = useAction()
  const [amount, setAmount] = useState('')
  const add = () =>
    run(async () => {
      await addMoney(toPaise(amount), user.phone)
      setAmount('')
      await reload()
    })
  return (
    <Scroll title="My wallet">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && (
        <>
          <View style={box.card}>
            <Words>You have</Words>
            <Label style={text.title}>{rupees(data.balancePaise)}</Label>
            <Field keyboardType="number-pad" label="Add money (₹)" maxLength={5} onChangeText={(value) => setAmount(value.replace(/\D/g, ''))} value={amount} />
            <View style={box.row}>
              {['100', '200', '500'].map((value) => (
                <Chip key={value} label={`₹${value}`} on={value === amount} onPress={() => setAmount(value)} />
              ))}
            </View>
            {refused !== '' && <Words style={text.error}>{refused}</Words>}
            <Button busy={busy} disabled={toPaise(amount) < 1000} icon={icons.plus} label="Add money" onPress={() => void add()} />
          </View>
          {data.entries.map((entry) => (
            <View key={entry.id} style={[box.card, box.between]}>
              <View style={box.fill}>
                <Label style={text.strong}>{entryNames[entry.kind] ?? 'Change'}</Label>
                <Words>{showDate(entry.createdAt)}</Words>
              </View>
              <Label style={text.strong}>{rupees(entry.amountPaise)}</Label>
            </View>
          ))}
        </>
      )}
    </Scroll>
  )
}

/* ---------- Safety ---------- */

const contactsSchema = z.array(contactSchema)
const fetchContacts = () => api('/mobility/contacts', contactsSchema)

export function Safety() {
  const { config } = useTaxi()
  const { data, error, reload } = useLoad(fetchContacts)
  const { busy, error: refused, run } = useAction()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const add = () =>
    run(async () => {
      await api('/mobility/contacts', contactsSchema, { body: { name, phone }, method: 'POST' })
      setName('')
      setPhone('')
      await reload()
    })
  const remove = (id: string) =>
    run(async () => {
      await api(`/mobility/contacts/${id}`, contactsSchema, { method: 'DELETE' })
      await reload()
    })
  const number = config?.emergencyNumber ?? '112'
  return (
    <Scroll title="Safety">
      <Row body="Opens the phone" icon={icons.sos} onPress={() => void Linking.openURL(`tel:${number}`)} title={`Call ${number}`} />
      <Words>During a ride, the red button at the top alerts our team. We see these people and can call them.</Words>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.map((contact) => (
        <View key={contact.id} style={[box.card, box.between]}>
          <View style={box.fill}>
            <Label style={text.strong}>{contact.name}</Label>
            <Words>{showPhone(contact.phone)}</Words>
          </View>
          <IconButton icon={icons.trash} label={`Remove ${contact.name}`} onPress={() => void remove(contact.id)} />
        </View>
      ))}
      <View style={box.card}>
        <Label style={text.strong}>Add a person you trust</Label>
        <Field label="Name" maxLength={60} onChangeText={setName} value={name} />
        <Field keyboardType="phone-pad" label="Phone" onChangeText={(value) => setPhone(toPhone(value))} value={phone} />
        {refused !== '' && <Words style={text.error}>{refused}</Words>}
        <Button busy={busy} disabled={name.trim().length < 2 || phone.length !== 10} icon={icons.add} label="Save" onPress={() => void add()} />
      </View>
    </Scroll>
  )
}

/* ---------- Help ---------- */

const ticketsSchema = z.array(ticketSchema)
const fetchTickets = () => api('/mobility/tickets', ticketsSchema)
const ticketWords = { closed: 'Closed', in_progress: 'We answered', open: 'Waiting for our team' }

/** What was asked before, and the way to a new question. */
export function Help({ isInFront }: { isInFront: boolean }) {
  const { open } = useTaxi()
  const { data, error, reload } = useLoad(fetchTickets, isInFront ? 30_000 : 0)
  return (
    <Scroll title="Rides & rental help">
      <Button icon={icons.plus} label="Raise a ticket" onPress={() => open({ name: 'askHelp' })} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Notice body="Tell us about a ride, a payment or a lost item. We answer here." icon={icons.help} title="No tickets yet" />}
      {data?.map((ticket) => (
        <Row
          body={`${ticketWords[ticket.status]}\n${showDate(ticket.createdAt)}`}
          icon={icons.chat}
          key={ticket.id}
          on={ticket.status === 'in_progress'}
          onPress={() => open({ id: ticket.id, name: 'ticket' })}
          title={ticket.category}
        />
      ))}
    </Scroll>
  )
}

/** A new question, about one ride or about anything. */
export function AskHelp({ rideId }: { rideId?: string | undefined }) {
  const { back, config, open } = useTaxi()
  const { busy, error: refused, run } = useAction()
  const [category, setCategory] = useState('')
  const [words, setWords] = useState('')
  const send = () =>
    run(async () => {
      const ticket = await api('/mobility/tickets', ticketSchema, { body: { category, rideId: rideId ?? null, text: words }, method: 'POST' })
      back()
      open({ id: ticket.id, name: 'ticket' })
    })
  return (
    <Scroll title="Raise a ticket">
      <View style={box.card}>
        <Label style={text.strong}>What is it about?</Label>
        {rideId && <Words>Our team sees which ride you mean.</Words>}
        <View style={[box.row, box.wrap]}>
          {config?.ticketCategories.map((one) => (
            <Chip key={one} label={one} on={one === category} onPress={() => setCategory(one)} />
          ))}
        </View>
        <Field label="What happened?" maxLength={2000} multiline onChangeText={setWords} value={words} />
        {refused !== '' && <Words style={text.error}>{refused}</Words>}
        <Button busy={busy} disabled={!category || words.trim().length < 5} icon={icons.send} label="Send to our team" onPress={() => void send()} />
      </View>
    </Scroll>
  )
}

export function Ticket({ id }: { id: string }) {
  const { back } = useTaxi()
  const load = useCallback(async () => (await fetchTickets()).find((ticket) => ticket.id === id) ?? null, [id])
  const { data: ticket, error, reload } = useLoad(load, 20_000)
  const { busy, error: refused, run } = useAction()
  const [words, setWords] = useState('')
  const send = () =>
    run(async () => {
      await api(`/mobility/tickets/${id}/messages`, ticketSchema, { body: { text: words }, method: 'POST' })
      setWords('')
      await reload()
    })
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <Header onBack={back} title={ticket?.category ?? 'Help'} />
      <ScrollView contentContainerStyle={box.content} style={box.fill}>
        {ticket === undefined && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {ticket === null && <Notice icon={icons.help} title="This request is gone" />}
        {ticket?.messages.map((message) => (
          <View key={message.id} style={[styles.message, !message.isStaff && styles.mine]}>
            <Words style={message.isStaff ? styles.words : styles.mineWords}>{message.text}</Words>
            <Label style={[text.small, !message.isStaff && styles.mineTime]}>
              {message.isStaff ? 'Our team' : 'You'}, {showDate(message.createdAt)}
            </Label>
          </View>
        ))}
        {ticket?.status === 'closed' && <Words style={styles.closed}>This ticket is closed. Raise a new one if you still need help.</Words>}
      </ScrollView>
      {ticket && ticket.status !== 'closed' && (
        <Footer error={refused}>
          <Field label="Answer" maxLength={2000} multiline onChangeText={setWords} value={words} />
          <Button busy={busy} disabled={!words.trim()} icon={icons.send} label="Send" onPress={() => void send()} />
        </Footer>
      )}
    </KeyboardAvoidingView>
  )
}

/* ---------- Invite ---------- */

const fetchReferral = () => api('/mobility/referral', referralSchema)
export function Invite() {
  const { data, error, reload } = useLoad(fetchReferral)
  const { busy, error: refused, run } = useAction()
  const [code, setCode] = useState('')
  const use = () =>
    run(async () => {
      await api('/mobility/referral', referralSchema, { body: { code }, method: 'POST' })
      await reload()
    })
  if (!data) {
    return <Scroll title="Invite a friend">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Scroll>
  }
  if (!data.isEnabled) {
    return (
      <Scroll title="Invite a friend">
        <Notice icon={icons.gift} title="There are no rewards right now" />
      </Scroll>
    )
  }
  const message = `Ride with Infinity and use my code ${data.code}. You get ${rupees(data.invitedPaise)} after your first rides.`
  return (
    <Scroll title="Invite a friend">
      <View style={box.card}>
        <Words>Your code</Words>
        <Label selectable style={text.title}>
          {data.code}
        </Label>
        <Words>
          Your friend gets {rupees(data.invitedPaise)} and you get {rupees(data.referrerPaise)} after {data.rides} {data.rides === 1 ? 'ride' : 'rides'} of your friend.
        </Words>
        <Button icon={icons.send} label="Send my code" onPress={() => void Share.share({ message }).catch(() => {})} />
      </View>
      <Words>
        {data.invited} invited, {data.rewarded} rewarded
      </Words>
      {data.canUseCode && (
        <View style={box.card}>
          <Field autoCapitalize="characters" label="Did someone invite you?" maxLength={12} onChangeText={(value) => setCode(value.toUpperCase().trim())} placeholder="Code" value={code} />
          {refused !== '' && <Words style={text.error}>{refused}</Words>}
          <Button busy={busy} disabled={code.length < 4} icon={icons.check} label="Use this code" onPress={() => void use()} />
        </View>
      )}
    </Scroll>
  )
}

const styles = themed(() => ({
  message: {
    alignSelf: 'flex-start',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    maxWidth: '88%',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  mine: { alignSelf: 'flex-end', backgroundColor: color.brand, borderColor: color.brand },
  words: { color: color.text, fontSize: 14.5 },
  mineWords: { color: color.white, fontSize: 14.5 },
  mineTime: { color: '#FFFFFFCC' },
  closed: { textAlign: 'center' },
}))
