import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Linking } from 'react-native'
import { isMeasured, linePrice, planSchema, quantityText, rateSchema, services, unitNames } from '@shared/contracts/laundry'
import type { ServiceId, Window } from '@shared/contracts/laundry'
import { customerSchema, partnerOrderSchema, sellPlanSchema, subscriberSchema } from '@shared/contracts/laundry/partner'
import { UsersRound } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, SearchBox, Segment, Strong, Tag, Text, Toggle, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { Form } from './Form'
import { dayText, dayOf, newUuid, nextDays, rupees, toPaise, toQuantity } from './model'
import { Count, WindowChoice, useAct, useBack, useToday } from './parts'
import type { Shop } from './parts'

const ratesSchema = z.array(rateSchema)
const plansSchema = z.array(planSchema)
const customersSchema = z.array(customerSchema)
const subscribersSchema = z.array(subscriberSchema)

/** Someone stands at the counter. The bill, the bags and the receipt are made in one go. */
export function WalkInPage({ shop, phone: known = '', name: knownName = '', onDone, onBack }: { shop: Shop; phone?: string; name?: string; onDone: (orderId: string) => void; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const [key] = useState(newUuid)
  const loadRates = useCallback(() => api(`${shop.path}/rates`, ratesSchema), [shop.path])
  const { data, error, reload } = useLoad(loadRates, 0, `laundry:rates:${shop.id}`)
  const rates = (data ?? []).filter(({ isActive, service, unit }) => isActive && unit !== 'quote' && services[service].places.includes('shop'))
  const offered = [...new Set(rates.map((rate) => rate.service))]
  const [service, setService] = useState<ServiceId>()
  const [phone, setPhone] = useState(known)
  const [name, setName] = useState(knownName)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [bags, setBags] = useState(1)
  const [due, setDue] = useState<Window>()
  const [note, setNote] = useState('')
  const [isExpress, setExpress] = useState(false)
  const [paid, setPaid] = useState('')
  const [method, setMethod] = useState<'cash' | 'upi'>('cash')
  const [found, setFound] = useState('')

  const lines = rates.flatMap((rate) => {
    const quantity = toQuantity(amounts[rate.id] ?? '', rate.unit)
    return quantity ? [{ quantity, rate }] : []
  })
  const express = { isOn: isExpress, surchargeBps: shop.expressBps }
  const total = lines.reduce((sum, { quantity, rate }) => sum + linePrice(rate, quantity, express), 0)
  const shown = service ?? offered[0]
  const search = () => void act(async () => {
    const [one] = await api(`${shop.path}/customers?search=${phone}`, customersSchema)
    setFound(one ? `${one.orders} orders here, last on ${dayOf(one.lastAt)}` : 'New here')
    if (one && !name) setName(one.name)
  })
  const save = () =>
    void act(async () => {
      if (!due) throw new Error('Choose when it is ready.')
      const paidPaise = toPaise(paid || '0')
      if (paidPaise === undefined) throw new Error('Enter what was paid, such as 200.')
      const wrong = rates.find((rate) => (amounts[rate.id] ?? '').trim() !== '' && toQuantity(amounts[rate.id]!, rate.unit) === undefined)
      if (wrong) throw new Error(`${wrong.name}: enter ${isMeasured(wrong.unit) ? 'a number such as 2.5' : 'a whole number'}.`)
      const order = await api(`${shop.path}/orders`, partnerOrderSchema, {
        body: { bags, due, isExpress, lines: lines.map(({ quantity, rate }) => ({ quantity, rateId: rate.id })), method, name: name.trim(), note, paidPaise, phone, preferences: [] }, headers: { 'Idempotency-Key': key }, method: 'POST',
      })
      onDone(order.id)
    })

  return (
    <Page bar={<Button busy={busy} disabled={!lines.length || phone.length !== 10 || name.trim().length < 2} label={`Take it in for ${rupees(total)}`} onPress={save} />} onBack={onBack} title="At the counter">
      <Card title="1. Who is it?">
        <Row><Fill><Input keyboardType="phone-pad" label="Mobile number" maxLength={10} onChangeText={(text) => { setPhone(text.replace(/\D/g, '')); setFound('') }} value={phone} /></Fill><Button disabled={phone.length !== 10} label="Find" onPress={search} tone="soft" /></Row>
        {found !== '' && <Text tone="muted">{found}</Text>}
        <Input label="Name" maxLength={80} onChangeText={setName} value={name} />
        <Text size="caption" tone="muted">If this number has an Infinity account, the order shows in that app too.</Text>
      </Card>
      <Card title="2. What do they bring?">
        {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
          <>
            <Choices label="Service" onPress={setService} options={offered.map((id) => [id, services[id].name] as const)} value={shown} />
            {rates.filter((rate) => rate.service === shown).map((rate) => <Input key={rate.id} keyboardType="decimal-pad" label={`${rate.name}, ${rupees(rate.pricePaise)} per ${unitNames[rate.unit]}`} maxLength={6} onChangeText={(text) => setAmounts((now) => ({ ...now, [rate.id]: text }))} value={amounts[rate.id] ?? ''} />)}
            {lines.map(({ quantity, rate }) => <Row key={rate.id}><Fill><Text>{`${rate.name}, ${quantityText(quantity, rate.unit)}`}</Text></Fill><Strong>{rupees(linePrice(rate, quantity, express))}</Strong></Row>)}
          </>
        )}
        {shop.expressHours > 0 && <Row><Fill><Strong>{`Express, ready in ${shop.expressHours} hours`}</Strong></Fill><Toggle label="Express" onChange={setExpress} value={isExpress} /></Row>}
        <Count label="Bags" max={30} min={1} onChange={setBags} value={bags} />
        <Input label="Marks, stains or wishes" maxLength={500} multiline onChangeText={setNote} value={note} />
      </Card>
      <Card title="3. When is it ready?"><WindowChoice label="Day" onChange={setDue} shop={shop} value={due} /></Card>
      <Card title="4. Money">
        <Input keyboardType="decimal-pad" label={`Paid now (₹), of ${rupees(total)}`} maxLength={9} onChangeText={setPaid} value={paid} />
        <Choices label="How?" onPress={setMethod} options={[['cash', 'Cash'], ['upi', 'My own UPI']] as const} value={method} />
        <Text size="caption" tone="muted">This money is yours already. Infinity takes no commission from it and does not pay it out again.</Text>
      </Card>
    </Page>
  )
}

export function CustomersPage({ shop, tabs, onWalkIn }: { shop: Shop; tabs: ReactNode; onWalkIn: (customer: { phone: string; name: string }) => void }) {
  const [part, setPart] = useState<'all' | 'plans'>('all')
  const [search, setSearch] = useState('')
  const load = useCallback(() => api(`${shop.path}/customers?search=${encodeURIComponent(search.trim())}`, customersSchema), [search, shop.path])
  const { data, error, reload } = useLoad(load)
  const today = useToday()
  const head = <Segment onChange={setPart} options={[['all', 'Everyone'], ['plans', 'Subscribers']] as const} value={part} />
  if (part === 'plans') return <SubscribersPage head={head} shop={shop} tabs={tabs} title="Customers" />
  return (
    <Page onRefresh={reload} tabs={tabs} tail={head} title="Customers">
      <SearchBox label="Name or phone" onChange={setSearch} value={search} />
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : !data.length ? <Empty icon={UsersRound}>Your customers show here after their first order.</Empty> : data.map((one) => (
        <Box key={one.id}>
          <Row><Fill><Strong>{one.name}</Strong><Text size="caption" tone="muted">{`${one.orders} ${one.orders === 1 ? 'order' : 'orders'} · last ${dayText(dayOf(one.lastAt), today)}`}</Text></Fill>{one.isSubscriber && <Tag label="Plan" tone="success" />}<Strong>{rupees(one.spentPaise)}</Strong></Row>
          <Row><Link label="Call" onPress={() => void Linking.openURL(`tel:+91${one.phone}`)} />{shop.may('counter') && <Link label="New order at the counter" onPress={() => onWalkIn({ name: one.name, phone: one.phone })} />}</Row>
        </Box>
      ))}
    </Page>
  )
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function SubscribersPage({ shop, tabs, head, title }: { shop: Shop; tabs: ReactNode; head?: ReactNode; title: string }) {
  const load = useCallback(() => api(`${shop.path}/subscribers`, subscribersSchema), [shop.path])
  const { data, error, reload } = useLoad(load, 0, `laundry:subscribers:${shop.id}`)
  const [isSelling, setSelling] = useState(false)
  const today = useToday()
  if (isSelling) return <SellPlanPage onBack={() => setSelling(false)} onDone={async () => { await reload(); setSelling(false) }} shop={shop} />
  const active = data?.filter(({ status }) => status === 'active') ?? []
  /** Little left, or few days: the time to talk about the next plan. */
  const isLow = (one: (typeof active)[number]) => one.leftPickups <= 1 || Date.parse(one.endDay) - Date.parse(today) <= 5 * 86_400_000
  const row = (one: (typeof active)[number]) => (
    <Box key={one.id}>
      <Row><Fill><Strong>{one.customer.name}</Strong><Text size="caption" tone="muted">{one.name}</Text></Fill>{one.isPaused ? <Tag label="Paused" /> : isLow(one) && one.status === 'active' ? <Tag label="Ends soon" tone="warning" /> : <Tag label={one.status === 'active' ? 'Active' : 'Ended'} tone={one.status === 'active' ? 'success' : 'neutral'} />}</Row>
      <Text>{`Left: ${[`${one.leftGrams / 1000} kg`, one.leftPieces > 0 && `${one.leftPieces} to iron`, `${one.leftPickups} pickups`].filter(Boolean).join(', ')}`}</Text>
      <Text size="caption" tone="muted">{`Until ${dayText(one.endDay, today)}${one.weekdays.length ? ` · every ${one.weekdays.map((day) => weekdays[day]).join(', ')}` : ''}`}</Text>
      {one.customer.phone !== '' && <Link label="Call" onPress={() => void Linking.openURL(`tel:+91${one.customer.phone}`)} />}
    </Box>
  )
  return (
    <Page onRefresh={reload} tabs={tabs} tail={head} title={title}>
      {shop.may('counter') && <Button label="Sell a plan at the counter" onPress={() => setSelling(true)} />}
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : !data.length ? <Empty icon={UsersRound}>Nobody has a plan yet.</Empty> : (
        <>{active.map(row)}{data.length > active.length && <Heading>Earlier plans</Heading>}{data.filter(({ status }) => status !== 'active').map(row)}</>
      )}
    </Page>
  )
}

function SellPlanPage({ shop, onDone, onBack }: { shop: Shop; onDone: () => Promise<unknown>; onBack: () => void }) {
  const load = useCallback(() => api(`${shop.path}/plans`, plansSchema), [shop.path])
  const { data, error, reload } = useLoad(load, 0, `laundry:plans:${shop.id}`)
  const now = useNow(60_000)
  const [key] = useState(newUuid)
  const [planId, setPlanId] = useState<string>()
  useBack(onBack)
  const plans = data?.filter(({ isActive }) => isActive) ?? []
  const plan = plans.find(({ id }) => id === planId) ?? plans[0]
  if (!data || !plan) return <Page onBack={onBack} title="Sell a plan">{!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : <Empty>Make a plan first, under More.</Empty>}</Page>
  return (
    <Form
      fields={[{ key: 'phone', kind: 'phone', label: 'Mobile number of the customer' }, { key: 'startDay', kind: 'choice', label: 'First day', options: nextDays(7, now).map((day) => [day, dayText(day, dayOf(now))] as const) }, { key: 'method', kind: 'choice', label: `They pay ${rupees(plan.pricePaise)}`, options: [['cash', 'In cash'], ['upi', 'To my own UPI']] }]}
      initial={{ method: 'cash', phone: '', startDay: dayOf(now) }}
      intro="The customer books pickups with the plan in the Infinity app, so this number needs an account there."
      onBack={onBack}
      onSend={async (body) => {
        await api(`${shop.path}/plans/${plan.id}/sell`, subscribersSchema, { body, headers: { 'Idempotency-Key': key }, method: 'POST' })
        await onDone()
      }}
      schema={sellPlanSchema}
      submit={`Sell for ${rupees(plan.pricePaise)}`}
      title="Sell a plan"
    >
      <Choices label="Plan" onPress={setPlanId} options={plans.map((one) => [one.id, `${one.name} ${rupees(one.pricePaise)}`] as const)} value={plan.id} />
    </Form>
  )
}
