import { useCallback, useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { subscriptionSchema } from '@shared/contracts/laundry'
import type { PlanDto, SubscriptionDto } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { newId, rupees, showDate } from '../../kit/format'
import { fetchWallet, payFromBalance, payOnline } from '../../kit/pay'
import { CancelSheet, Chip, Chips, Failed, Header, Notice, Option, Press, Sheet, SkeletonList, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, Label, color, themed } from '../../ui'
import { dayOf, dayText, hoursText, planBars } from './model'
import { Tag } from './parts'
import { useAction, useLaundry } from './store'

const listSchema = z.array(subscriptionSchema)
const fetchPlans = () => api('/laundry/subscriptions', listSchema)
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const windows = [8, 10, 12, 14, 16, 18]
const nextDays = (today: string, count: number) => Array.from({ length: count }, (_, i) => dayOf(Date.parse(`${today}T12:00:00+05:30`) + i * 86_400_000))
const stateNames: Record<SubscriptionDto['status'], string> = { active: 'Active', awaiting_payment: 'Not paid yet', cancelled: 'Cancelled', ended: 'Ended', expired: 'Not paid' }

function Bars({ plan }: { plan: SubscriptionDto }) {
  return planBars(plan).map(({ all, name, unit, used }) => (
    <View key={name} style={styles.bar}>
      <View style={box.between}><Words>{name}</Words><Words>{`${used} of ${all}${unit ? ` ${unit}` : ''} used`}</Words></View>
      <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, Math.round((used / all) * 100))}%` }]} /></View>
    </View>
  ))
}

export function PlansPage() {
  const { back, open } = useLaundry()
  const { data, error, reload } = useLoad(fetchPlans, 0, 'laundry-plans')
  return (
    <View style={box.fill}>
      <Header onBack={back} title="Your plans" />
      <ScrollView contentContainerStyle={box.content}>
        {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[150, 150]} />) : data.length ? data.map((plan) => (
          <Press key={plan.id} onPress={() => open({ id: plan.id, name: 'plan' })} style={box.card}>
            <View style={box.between}><Words style={[text.title, box.fill]}>{plan.name}</Words><Tag label={plan.isPaused ? 'Paused' : stateNames[plan.status]} tone={plan.status === 'active' && !plan.isPaused ? 'good' : 'plain'} /></View>
            <Words style={text.small}>{plan.shop.name}</Words>
            {plan.status === 'active' && <Bars plan={plan} />}
          </Press>
        )) : <Notice body="A plan has washing, ironing and pickups for a month, at a lower price." icon={icons.clock} title="No plan yet" />}
        <Button icon={icons.search} label="See shops with plans" onPress={() => open({ name: 'shops', only: 'plans', title: 'Shops with plans' })} />
      </ScrollView>
    </View>
  )
}

export function PlanPage({ id }: { id: string }) {
  const { back } = useLaundry()
  const load = useCallback(() => api(`/laundry/subscriptions/${id}`, subscriptionSchema), [id])
  const { data, error, reload } = useLoad(load, 0, `laundry-plan-${id}`)
  if (!data) return <View style={box.fill}><Header onBack={back} title="Your plan" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[170, 120]} />}</View>
  return <Loaded key={`${data.weekdays.join()}-${data.hour}`} plan={data} reload={reload} />
}

function Loaded({ plan, reload }: { plan: SubscriptionDto; reload: () => Promise<void> }) {
  const { back, book, open, user } = useLaundry()
  const { busy, error, run } = useAction()
  const { data: wallet } = useLoad(fetchWallet)
  const [today] = useState(() => dayOf(Date.now()))
  const [days, setDays] = useState(plan.weekdays)
  const [hour, setHour] = useState(plan.hour)
  const [isCancelling, setCancelling] = useState(false)
  const isActive = plan.status === 'active'
  const next = plan.nextPickup
  const address = book?.address
  const send = async (path: string, body: object = {}, method: 'POST' | 'PUT' = 'POST') => {
    await api(`/laundry/subscriptions/${plan.id}${path}`, subscriptionSchema, { body, method })
    await reload()
  }
  const pay = (way: 'online' | 'wallet') => void run(async () => {
    try {
      await (way === 'wallet' ? payFromBalance(plan.id) : payOnline(plan.id, user.phone))
    } finally {
      await reload()
    }
  })
  return (
    <View style={box.fill}>
      <Header onBack={back} title={plan.name} />
      <ScrollView contentContainerStyle={box.content}>
        <View style={box.card}>
          <View style={box.between}><Words style={[text.title, box.fill]}>{plan.shop.name}</Words><Tag label={plan.isPaused ? 'Paused' : stateNames[plan.status]} tone={isActive && !plan.isPaused ? 'good' : 'plain'} /></View>
          <Words>{`${dayText(plan.startDay, today)} to ${dayText(plan.endDay, today)}${isActive ? ` · ${plan.daysLeft} days left` : ''}`}</Words>
          <Bars plan={plan} />
          <Words style={text.small}>{`Above the plan, one kg costs ${rupees(plan.extraKgPaise)}. You always see it before you pay.`}</Words>
        </View>
        {error !== '' && <Words style={text.error}>{error}</Words>}
        {plan.status === 'awaiting_payment' && (
          <View style={box.card}>
            <Words style={text.strong}>{`Pay ${rupees(plan.totalPaise)} to start`}</Words>
            <Button busy={busy} icon={icons.wallet} label="Pay with UPI or card" onPress={() => pay('online')} />
            {(wallet?.balancePaise ?? 0) >= plan.totalPaise && <TextLink label={`Pay from the wallet (${rupees(wallet!.balancePaise)})`} onPress={() => pay('wallet')} />}
          </View>
        )}
        {isActive && (
          <View style={box.card}>
            <Words style={text.strong}>Repeating pickup</Words>
            {next && <View style={box.between}><Words style={box.fill}>{`Next: ${dayText(next.day, today)}, ${hoursText(next.hour)}`}</Words><TextLink label="Skip" onPress={() => void run(() => send('/skip', { day: next.day, isSkipped: true }))} /></View>}
            {plan.skipped.map((day) => <View key={day} style={box.between}><Words style={box.fill}>{`Skipped: ${dayText(day, today)}`}</Words><TextLink label="Undo" onPress={() => void run(() => send('/skip', { day, isSkipped: false }))} /></View>)}
            <Chips>{weekdays.map((name, day) => <Chip key={name} label={name} on={days.includes(day)} onPress={() => setDays((now) => (now.includes(day) ? now.filter((one) => one !== day) : [...now, day].sort()))} />)}</Chips>
            <Chips>{windows.map((one) => <Chip key={one} label={hoursText(one)} on={hour === one} onPress={() => setHour(one)} />)}</Chips>
            <Words style={text.small}>{address ? `Collected at ${address.line}, ${address.city}` : 'Choose an address first.'}</Words>
            <TextLink label="Change the address" onPress={() => open({ name: 'addresses' })} />
            <Button busy={busy} disabled={days.length > 0 && !address} label={days.length ? 'Save the days' : 'Stop repeating'} onPress={() => void run(() => send('/schedule', { address: address ?? null, hour, weekdays: days }, 'PUT'))} />
            <Words style={text.small}>We book each pickup one day before. If your plan is used up or the time is full, we ask you first. Nothing is charged by itself.</Words>
          </View>
        )}
        {isActive && (
          <View style={styles.links}>
            {plan.isPaused ? <Button busy={busy} label="Start again" onPress={() => void run(() => send('/resume'))} /> : plan.maxPauseDays > plan.pausedDays && (
              <TextLink label={`Pause (${plan.maxPauseDays - plan.pausedDays} days left)`} onPress={() => Alert.alert('Pause this plan?', 'No pickup is booked while it is paused. The plan ends later by the days it was paused.', [{ style: 'cancel', text: 'No' }, { onPress: () => void run(() => send('/pause')), text: 'Pause' }])} />
            )}
            <TextLink label="Cancel this plan" onPress={() => setCancelling(true)} tint={color.error} />
          </View>
        )}
        {!isActive && plan.status !== 'awaiting_payment' && <Button label="Buy a plan again" onPress={() => open({ id: plan.shop.id, name: 'shop' })} />}
        {plan.uses.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>What was used</Words>
            {plan.uses.map((use) => (
              <Press key={use.orderId} onPress={() => open({ id: use.orderId, name: 'order' })} style={box.between}>
                <Words style={box.fill}>{`#${use.number} · ${showDate(use.at)}`}</Words>
                <Words>{use.status === 'released' ? 'Given back' : [use.grams > 0 && `${use.grams / 1000} kg`, use.pieces > 0 && `${use.pieces} items`, use.pickups > 0 && '1 pickup'].filter(Boolean).join(', ') || '-'}</Words>
              </Press>
            ))}
          </View>
        )}
      </ScrollView>
      {isCancelling && <CancelSheet label="Cancel the plan" onCancel={(reason) => send('/cancel', { reason })} onClose={() => setCancelling(false)} reasons={['I do not need it any more', 'I am moving away', 'I am not happy with the shop', 'It is too expensive']} />}
    </View>
  )
}

export function BuySheet({ plan, onClose }: { plan: PlanDto; onClose: () => void }) {
  const { open } = useLaundry()
  const { busy, error, run } = useAction()
  const [today] = useState(() => dayOf(Date.now()))
  const [startDay, setStartDay] = useState(today)
  const [isAgreed, setAgreed] = useState(false)
  const [key] = useState(newId)
  const buy = () =>
    void run(async () => {
      const bought = await api(`/laundry/plans/${plan.id}/buy`, subscriptionSchema, { body: { expectedPaise: plan.pricePaise, startDay }, headers: { 'Idempotency-Key': key }, method: 'POST' })
      onClose()
      open({ id: bought.id, name: 'plan' })
    })
  return (
    <Sheet footer={<Button busy={busy} disabled={!isAgreed} label={`Continue to pay ${rupees(plan.pricePaise)}`} onPress={buy} />} onClose={onClose} title={plan.name}>
      <Words>{[`${plan.days} days`, plan.grams > 0 && `${plan.grams / 1000} kg washing`, plan.pieces > 0 && `${plan.pieces} items ironed`, `${plan.pickups} free pickups and returns`].filter(Boolean).join(' · ')}</Words>
      {plan.about !== '' && <Words>{plan.about}</Words>}
      <Label style={text.strong}>First day</Label>
      <Chips>{nextDays(today, 10).map((day) => <Chip key={day} label={dayText(day, today)} on={startDay === day} onPress={() => setStartDay(day)} />)}</Chips>
      <Words style={text.small}>{`Other services are not part of the plan. Extra weight costs ${rupees(plan.extraKgPaise)} per kg, and you approve it each time. ${plan.maxPauseDays ? `You can pause for up to ${plan.maxPauseDays} days.` : 'It cannot be paused.'} It ends by itself and is never renewed without you.`}</Words>
      <Option label="I have read this" on={isAgreed} onPress={() => setAgreed(!isAgreed)} role="checkbox" />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = themed(() => ({
  bar: { gap: 5 },
  track: { backgroundColor: color.line, borderRadius: 4, height: 7, overflow: 'hidden' },
  fill: { backgroundColor: color.purple, borderRadius: 4, height: 7 },
  links: { alignItems: 'flex-start', gap: 14 },
}))
