import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Share } from 'react-native'
import { claimSchema, planSchema, problemNames, reviewSchema, services } from '@shared/contracts/laundry'
import type { PlanDto } from '@shared/contracts/laundry'
import { addClosureSchema, closureSchema, couponSchema, earningsSchema, reportSchema, roleNames, saveCouponSchema, savePlanSchema, saveStaffSchema, staffSchema } from '@shared/contracts/laundry/partner'
import type { CouponDto } from '@shared/contracts/laundry/partner'
import { Bike, CalendarDays, CalendarX2, ChartColumn, CircleHelp, ClipboardList, IndianRupee, Layers, LogOut, MapPin, Repeat, Settings, Star, Store, TicketPercent, Users, WashingMachine } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, MenuRow, Page, Row, Stars, Strong, Tag, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { Form } from './Form'
import { dayOf, dayText, inForm, nextDays, rupees, timeText } from './model'
import { Line, useAct, useBack, useStaff, useToday } from './parts'
import type { Shop } from './parts'
import { partNames } from './Setup'
import type { ShopPart } from './Setup'

export type MorePage = ShopPart | 'services' | 'rates' | 'plans' | 'coupons' | 'closures' | 'staff' | 'earnings' | 'reports' | 'reviews' | 'claims' | 'calendar' | 'journeys' | 'new-shop'

/** The menu. A line shows only when the role allows what is behind it. */
export function More({ shop, tabs, onOpen, onServices, onLogout, children }: { shop: Shop; tabs: ReactNode; onOpen: (page: MorePage) => void; onServices: () => void; onLogout: () => void; children?: ReactNode }) {
  const { may } = shop
  const groups: readonly (readonly [string, readonly (readonly [MorePage, LucideIcon, string, string, boolean])[]])[] = [
    ['Your business', [
      ['about', Store, partNames.about, 'Name, address and photos', may('own')], ['services', WashingMachine, 'Services', 'What you offer, and where', may('own')], ['rates', IndianRupee, 'Prices', 'By weight, piece, area or hour', may('manage')], ['plans', Repeat, 'Monthly plans', 'Weight, pickups and price', may('own')],
      ['coupons', TicketPercent, 'Coupons', 'You pay for your own coupons', may('manage')], ['hours', MapPin, partNames.hours, `${shop.openTime} to ${shop.closeTime}`, may('own')], ['delivery', Bike, partNames.delivery, 'Riders, fees and cash', may('own')], ['extras', Settings, partNames.extras, 'Prices for wishes and express', may('own')],
      ['closures', CalendarX2, 'Days off', 'Close for one day or more', may('manage')],
    ]],
    ['People and work', [['staff', Users, 'Staff', 'Each person has a login and a role', may('manage')], ['calendar', CalendarDays, 'Calendar', 'Visits and fittings', may('visit') || may('orders')], ['journeys', Bike, 'My journeys', 'What you collect and bring yourself', may('ride')]]],
    ['Money and customers', [['earnings', IndianRupee, 'Earnings', 'What you earned and what was paid', may('money')], ['reports', ChartColumn, 'Reports', 'Orders by day and by service', may('money') || may('manage')], ['reviews', Star, 'Reviews', shop.ratingCount ? `${shop.rating} from ${shop.ratingCount}` : 'None yet', may('orders') || may('money')], ['claims', CircleHelp, 'Complaints', 'Missing, damaged or wrong items', may('orders')]]],
  ]
  return (
    <Page tabs={tabs} title="More">
      <Box><Strong>{shop.name}</Strong><Text tone="muted">{`You are: ${roleNames[shop.role]}`}</Text></Box>
      {children}
      {groups.map(([title, rows]) => {
        const shown = rows.filter(([, , , , isAllowed]) => isAllowed)
        return shown.length ? <Card key={title} title={title}>{shown.map(([id, icon, name, sub]) => <MenuRow icon={icon} key={id} onPress={() => onOpen(id)} sub={sub} title={name} />)}</Card> : null
      })}
      <Card title="Your account">
        {may('own') && <MenuRow icon={Store} onPress={() => onOpen('new-shop')} sub="Another address with its own prices and staff" title="Add a branch" />}
        <MenuRow icon={Layers} onPress={onServices} sub="Papers and other businesses" title="My services" />
        <MenuRow danger icon={LogOut} onPress={onLogout} title="Log out" />
      </Card>
    </Page>
  )
}

/** Loads a list and shows it, or what went wrong. */
function Loaded<T extends z.ZodType>({ shop, path, schema, title, onBack, children }: { shop: Shop; path: string; schema: T; title: string; onBack: () => void; children: (data: z.infer<T>, reload: () => Promise<void>, change: (next: z.infer<T>) => void) => ReactNode }) {
  const load = useCallback(() => api(`${shop.path}${path}`, schema), [path, schema, shop.path])
  const { data, error, reload, change } = useLoad(load, 0, `laundry:${path}:${shop.id}`)
  return <Page onBack={onBack} onRefresh={reload} title={title}>{data === undefined ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : children(data, reload, (next) => change(() => next))}</Page>
}

/* ---------- Plans ---------- */

const plansSchema = z.array(planSchema)
export function PlansPage({ shop, onChanged, onBack }: { shop: Shop; onChanged: () => Promise<unknown>; onBack: () => void }) {
  const [editing, setEditing] = useState<PlanDto | 'new'>()
  const close = useCallback(() => setEditing(undefined), [])
  useBack(editing ? close : onBack)
  const plan = editing === 'new' ? undefined : editing
  if (editing) {
    return (
      <Form
        fields={[
          { key: 'name', label: 'Name, such as Standard' }, { key: 'pricePaise', kind: 'money', label: 'Price (₹)' }, { key: 'days', kind: 'count', label: 'Days, such as 30' }, { key: 'grams', kind: 'kilos', label: 'Kilos of washing. 0: none' }, { key: 'pieces', kind: 'count', label: 'Pieces to iron. 0: none' },
          { key: 'pickups', kind: 'count', label: 'Pickups, with their return' }, { key: 'extraKgPaise', kind: 'money', label: 'Each kilo above it (₹)' }, { key: 'maxPauseDays', kind: 'count', label: 'Days it can be paused. 0: not at all' }, { key: 'about', kind: 'long', label: 'More about it (optional)' }, { key: 'isActive', kind: 'toggle', label: 'Customers can buy it' },
        ]}
        initial={{ about: plan?.about ?? '', days: String(plan?.days ?? 30), extraKgPaise: plan ? inForm(plan.extraKgPaise) : '', grams: plan ? String(plan.grams / 1000) : '', isActive: plan?.isActive ?? true, maxPauseDays: String(plan?.maxPauseDays ?? 0), name: plan?.name ?? '', pickups: plan ? String(plan.pickups) : '', pieces: String(plan?.pieces ?? 0), pricePaise: plan ? inForm(plan.pricePaise) : '' }}
        onBack={close}
        onSend={async (body) => {
          await api(`${shop.path}/plans${plan ? `/${plan.id}` : ''}`, plansSchema, { body, method: plan ? 'PUT' : 'POST' })
          await onChanged()
          close()
        }}
        schema={savePlanSchema}
        title={plan ? plan.name : 'A new plan'}
      />
    )
  }
  return (
    <Loaded onBack={onBack} path="/plans" schema={plansSchema} shop={shop} title="Monthly plans">
      {(plans) => (
        <>
          {plans.map((one) => <Box key={one.id} onPress={() => setEditing(one)}><Row><Fill><Strong>{one.name}</Strong><Text size="caption" tone="muted">{`${one.days} days · ${one.grams / 1000} kg · ${one.pieces} to iron · ${one.pickups} pickups · extra ${rupees(one.extraKgPaise)}/kg`}</Text></Fill>{!one.isActive && <Tag label="Off" />}<Strong>{rupees(one.pricePaise)}</Strong></Row></Box>)}
          {!plans.length && <Empty icon={Repeat}>Regular customers like a plan: a fixed price for weight and pickups.</Empty>}
          <Button label="Add a plan" onPress={() => setEditing('new')} />
          <Text size="caption" tone="muted">A change counts for new sales only. Plans that were sold keep what they have.</Text>
        </>
      )}
    </Loaded>
  )
}

/* ---------- Coupons ---------- */

const couponsSchema = z.array(couponSchema)
const spans = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', 'One year']] as const
export function CouponsPage({ shop, onBack }: { shop: Shop; onBack: () => void }) {
  const [editing, setEditing] = useState<CouponDto | 'new'>()
  const close = useCallback(() => setEditing(undefined), [])
  useBack(editing ? close : onBack)
  const now = useNow(60_000)
  const today = dayOf(now)
  const old = editing === 'new' ? undefined : editing
  if (editing) {
    return (
      <Form
        fields={[
          { key: 'code', kind: 'code', label: 'Code, such as FRESH50' }, { key: 'way', kind: 'choice', label: 'What does it give?', options: [['amount', 'An amount'], ['percent', 'A percentage']] }, { key: 'percentBps', kind: 'percent', label: 'Percent', when: ({ way }) => way === 'percent' },
          { key: 'amountPaise', kind: 'money', label: 'Amount (₹). For a percentage: the most it gives, 0 for no limit' }, { key: 'minimumPaise', kind: 'money', label: 'From an order of (₹). 0: any' }, { key: 'maxUses', kind: 'count', label: 'How often in all? Each customer can use it once' },
          { key: 'span', kind: 'choice', label: 'How long?', options: old ? [['keep', `Until ${dayText(old.toDay, today)}`], ...spans] : spans }, { key: 'isActive', kind: 'toggle', label: 'It can be used' },
        ]}
        initial={{ amountPaise: inForm(old?.amountPaise ?? 0), code: old?.code ?? '', isActive: old?.isActive ?? true, maxUses: String(old?.maxUses ?? 100), minimumPaise: inForm(old?.minimumPaise ?? 0), percentBps: inForm(old?.percentBps ?? 0), span: old ? 'keep' : '30', way: old?.percentBps ? 'percent' : 'amount' }}
        onBack={close}
        onSend={async (body) => {
          await api(`${shop.path}/coupons${old ? `/${old.id}` : ''}`, couponsSchema, { body, method: old ? 'PUT' : 'POST' })
          close()
        }}
        schema={saveCouponSchema}
        shape={({ span, ...rest }) => ({ percentBps: 0, ...rest, ...(old && span === 'keep' ? { fromDay: old.fromDay, toDay: old.toDay } : { fromDay: today, toDay: nextDays(1, now, Number(span))[0] }) })}
        title={old ? old.code : 'A new coupon'}
      />
    )
  }
  return (
    <Loaded onBack={onBack} path="/coupons" schema={couponsSchema} shop={shop} title="Coupons">
      {(coupons) => (
        <>
          {coupons.map((one) => <Box key={one.id} {...(shop.may('own') ? { onPress: () => setEditing(one) } : {})}><Row><Fill><Strong>{one.code}</Strong><Text size="caption" tone="muted">{`${one.percentBps ? `${one.percentBps / 100}%${one.amountPaise ? `, up to ${rupees(one.amountPaise)}` : ''}` : rupees(one.amountPaise)} · until ${dayText(one.toDay, today)} · used ${one.used} of ${one.maxUses}`}</Text></Fill>{(!one.isActive || one.toDay < today) && <Tag label="Off" />}</Row></Box>)}
          {!coupons.length && <Empty icon={TicketPercent}>No coupon yet.</Empty>}
          {shop.may('own') && <Button label="Add a coupon" onPress={() => setEditing('new')} />}
          <Text size="caption" tone="muted">You pay for your own coupons. Those of Infinity are paid by Infinity.</Text>
        </>
      )}
    </Loaded>
  )
}

/* ---------- Days off ---------- */

const closuresSchema = z.array(closureSchema.extend({ orders: z.number().int() }))
export function ClosuresPage({ shop, onBack }: { shop: Shop; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const now = useNow(60_000)
  const today = dayOf(now)
  const [day, setDay] = useState<string>()
  const [reason, setReason] = useState('')
  return (
    <Loaded onBack={onBack} path="/closures" schema={closuresSchema} shop={shop} title="Days off">
      {(closed, _reload, change) => (
        <>
          {closed.map((one) => (
            <Box alert={one.orders > 0} key={one.id}>
              <Row><Fill><Strong>{dayText(one.day, today)}</Strong>{one.reason !== '' && <Text size="caption" tone="muted">{one.reason}</Text>}</Fill><Link label="Open again" onPress={() => void act(async () => change(await api(`${shop.path}/closures/${one.id}`, closuresSchema, { method: 'DELETE' })))} /></Row>
              {one.orders > 0 && <Text tone="danger">{`${one.orders} ${one.orders === 1 ? 'order is' : 'orders are'} planned for this day. Give each one a new time.`}</Text>}
            </Box>
          ))}
          <Card title="Close on a day">
            <Choices label="Day" onPress={setDay} options={nextDays(21, now).filter((one) => !closed.some((known) => known.day === one)).map((one) => [one, dayText(one, today)] as const)} value={day} /><Input label="Reason (optional)" maxLength={120} onChangeText={setReason} value={reason} />
            <Button busy={busy} disabled={!day} label="Close on this day" onPress={() => void act(async () => { change(await api(`${shop.path}/closures`, closuresSchema, { body: addClosureSchema.parse({ day, reason }), method: 'POST' })); setDay(undefined); setReason('') })} />
          </Card>
          <Text size="caption" tone="muted">New customers cannot choose this day. Orders that are planned stay until you move them.</Text>
        </>
      )}
    </Loaded>
  )
}

/* ---------- Staff ---------- */

const staffList = z.array(staffSchema)
const roleOptions = (['manager', 'receptionist', 'inspector', 'quality', 'production', 'rider', 'professional', 'accountant'] as const).map((role) => [role, roleNames[role]] as const)
export function StaffPage({ shop, onBack }: { shop: Shop; onBack: () => void }) {
  const { data, error, reload, change } = useStaff(shop)
  const { act, busy } = useAct()
  const [editing, setEditing] = useState<{ phone: string; name: string; role: string }>()
  const close = useCallback(() => setEditing(undefined), [])
  useBack(editing ? close : onBack)
  if (editing) {
    return (
      <Form
        fields={[{ key: 'name', label: 'Name' }, { key: 'phone', kind: 'phone', label: 'Mobile number they log in with' }, { key: 'role', kind: 'choice', label: 'What do they do?', options: shop.role === 'owner' ? roleOptions : roleOptions.filter(([role]) => role !== 'manager') }]}
        initial={editing}
        intro="They log in to this app with their own number and accept once. Each role sees only what it needs."
        onBack={close}
        onSend={async (body) => {
          const next = await api(`${shop.path}/staff`, staffList, { body, method: 'POST' })
          change(() => next)
          close()
        }}
        schema={saveStaffSchema}
        title={editing.phone ? editing.name : 'Someone new'}
      />
    )
  }
  return (
    <Page onBack={onBack} onRefresh={reload} title="Staff">
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : data.map((one) => (
        <Box key={one.id}>
          <Row><Fill><Strong>{one.name}</Strong><Text size="caption" tone="muted">{`${roleNames[one.role]} · +91 ${one.phone}`}</Text></Fill>{one.status === 'invited' ? <Tag label="Not accepted yet" tone="warning" /> : one.openWork > 0 ? <Tag label={`${one.openWork} open`} tone="info" /> : null}</Row>
          {one.role !== 'owner' && <Row><Link label="Change the role" onPress={() => setEditing({ name: one.name, phone: one.phone, role: one.role })} /><Link danger disabled={busy} label="Remove" onPress={() => void act(async () => { const next = await api(`${shop.path}/staff/${one.id}`, staffList, { method: 'DELETE' }); change(() => next) }, `${one.name} can do nothing here any more.`)} /></Row>}
        </Box>
      ))}
      <Button label="Add someone" onPress={() => setEditing({ name: '', phone: '', role: 'receptionist' })} />
      <Text size="caption" tone="muted">Someone who still carries bags cannot be removed. Take the bags over first.</Text>
    </Page>
  )
}

/* ---------- Money ---------- */

export function EarningsPage({ shop, tabs, onBack }: { shop: Shop; tabs?: ReactNode; onBack?: () => void }) {
  const load = useCallback(() => api(`${shop.path}/earnings`, earningsSchema), [shop.path])
  const { data, error, reload } = useLoad(load, 0, `laundry:earnings:${shop.id}`)
  const today = useToday()
  useBack(onBack)
  return (
    <Page {...(onBack ? { onBack } : {})} onRefresh={reload} tabs={tabs} title="Earnings">
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
        <>
          <Box><Text tone="muted">{data.duePaise < 0 ? 'You owe Infinity' : 'Infinity pays you'}</Text><Text size="title">{rupees(Math.abs(data.duePaise))}</Text>{data.laterPaise > 0 && <Text size="caption" tone="muted">{`${rupees(data.laterPaise)} more when the time for complaints is over or the days of a plan have passed.`}</Text>}</Box>
          <Card title="How it is made">
            <Line name="Services">{rupees(data.servicePaise)}</Line><Line name="Plans">{rupees(data.plansPaise)}</Line><Line name="Your own journeys">{rupees(data.journeysPaise)}</Line><Line name="Commission">{rupees(-data.commissionPaise)}</Line>
            {data.refundsPaise > 0 && <Line name="Money back to customers">{rupees(-data.refundsPaise)}</Line>}<Line name="Earned">{rupees(data.earnedPaise)}</Line><Line name="You took it yourself">{rupees(-data.offlinePaise)}</Line><Line name="Paid to you before">{rupees(-data.paidPaise)}</Line>
          </Card>
          <Card title="Payouts">{data.payouts.length ? data.payouts.map((one) => <Row key={one.id}><Fill><Text>{timeText(one.createdAt, today)}</Text><Text size="caption" tone="muted">{one.reference}</Text></Fill><Strong>{rupees(one.amountPaise)}</Strong></Row>) : <Text tone="muted">Nothing was paid yet.</Text>}</Card>
          <Card title="Money you took">{data.receipts.length ? data.receipts.slice(0, 40).map((one) => <Row key={one.id}><Fill><Text>{`#${one.number} · ${one.method === 'cash' ? 'Cash' : 'UPI'}`}</Text><Text size="caption" tone="muted">{[timeText(one.createdAt, today), one.note].filter(Boolean).join(' · ')}</Text></Fill><Strong>{rupees(one.amountPaise)}</Strong></Row>) : <Text tone="muted">No cash or own UPI yet.</Text>}</Card>
        </>
      )}
    </Page>
  )
}

export function ReportsPage({ shop, onBack }: { shop: Shop; onBack: () => void }) {
  useBack(onBack)
  const now = useNow(60_000)
  const today = dayOf(now)
  const [days, setDays] = useState<'7' | '30' | '90'>('30')
  const path = `/report?from=${nextDays(1, now, 1 - Number(days))[0]}&to=${today}`
  return (
    <Loaded key={path} onBack={onBack} path={path} schema={reportSchema} shop={shop} title="Reports">
      {(report) => (
        <>
          <Choices label="Time" onPress={setDays} options={[['7', '7 days'], ['30', '30 days'], ['90', '90 days']] as const} value={days} />
          <Card
            action="Share"
            onAction={() => void Share.share({ message: ['Day,Orders,Amount', ...report.days.map((one) => `${one.day},${one.orders},${one.grossPaise / 100}`), '', 'Service,Orders,Amount', ...report.services.map((one) => `${services[one.service].name},${one.orders},${one.paise / 100}`)].join('\n') }).catch(() => {})}
            title="All orders"
          >
            <Line name="Orders">{report.orders}</Line><Line name="Amount">{rupees(report.grossPaise)}</Line><Line name="At the counter">{rupees(report.counterPaise)}</Line><Line name="Average order">{rupees(report.averagePaise)}</Line><Line name="Washed">{`${(report.grams / 1000).toFixed(1)} kg`}</Line>
            <Line name="Later than promised">{report.late}</Line><Line name="Done again">{report.rewashes}</Line><Line name="Cancelled or returned">{report.cancelled}</Line>
          </Card>
          <Card title="By service">{report.services.length ? report.services.map((one) => <Line key={one.service} name={`${services[one.service].name} (${one.orders})`}>{rupees(one.paise)}</Line>) : <Text tone="muted">No orders in this time.</Text>}</Card>
          {report.days.length > 0 && <Card title="By day">{[...report.days].reverse().map((one) => <Line key={one.day} name={`${dayText(one.day, today)} (${one.orders})`}>{rupees(one.grossPaise)}</Line>)}</Card>}
        </>
      )}
    </Loaded>
  )
}

/* ---------- What customers say ---------- */

function Answer({ label, onSend }: { label: string; onSend: (answer: string) => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [text, setText] = useState('')
  return <><Input label={label} maxLength={1000} multiline onChangeText={setText} value={text} /><Button busy={busy} disabled={text.trim().length < 3} label="Send" onPress={() => void act(() => onSend(text.trim()), 'Sent.')} tone="soft" /></>
}
const reviewsSchema = z.array(reviewSchema)
export function ReviewsPage({ shop, onBack }: { shop: Shop; onBack: () => void }) {
  useBack(onBack)
  const today = useToday()
  return (
    <Loaded onBack={onBack} path="/reviews" schema={reviewsSchema} shop={shop} title="Reviews">
      {(reviews, _reload, change) => reviews.length ? reviews.map((one) => (
        <Box key={one.id}>
          <Row><Fill><Strong>{one.name}</Strong></Fill><Stars value={one.stars} /></Row>{one.text !== '' && <Text>{one.text}</Text>}<Text size="caption" tone="muted">{dayText(dayOf(one.createdAt), today)}</Text>
          {one.reply ? <Text tone="muted">{`You: ${one.reply}`}</Text> : shop.may('manage') && <Answer label="Your answer, everyone can read it" onSend={async (answer) => change(await api(`${shop.path}/reviews/${one.id}/reply`, reviewsSchema, { body: { answer }, method: 'POST' }))} />}
        </Box>
      )) : <Empty icon={Star}>No review yet.</Empty>}
    </Loaded>
  )
}
const claimsSchema = z.array(claimSchema)
const claimNames = { checking: 'We are checking', closed: 'Closed', decided: 'Decided', open: 'New' } as const
export function ClaimsPage({ shop, onOrder, onBack }: { shop: Shop; onOrder: (id: string) => void; onBack: () => void }) {
  useBack(onBack)
  const today = useToday()
  return (
    <Loaded onBack={onBack} path="/claims" schema={claimsSchema} shop={shop} title="Complaints">
      {(claims, _reload, change) => claims.length ? (
        <>
          <Heading>Look first, then answer</Heading>
          {claims.map((one) => {
            const isOpen = one.status === 'open' || one.status === 'checking'
            return (
              <Box alert={isOpen} key={one.id}>
                <Row><Fill><Strong>{problemNames[one.problem]}</Strong><Text size="caption" tone="muted">{`Case ${one.number} · ${timeText(one.createdAt, today)}${one.reviewOf ? ` · second look at ${one.reviewOf}` : ''}`}</Text></Fill><Tag label={claimNames[one.status]} tone={isOpen ? 'warning' : 'neutral'} /></Row>
                <Text>{one.details}</Text><Link label={`Open order #${one.orderNumber}`} onPress={() => onOrder(one.orderId)} />
                {one.shopAnswer !== '' && <Text tone="muted">{`You: ${one.shopAnswer}`}</Text>}{one.decisionNote !== '' && <Text>{`Our decision: ${one.decisionNote}${one.refundPaise ? ` (${rupees(one.refundPaise)})` : ''}`}</Text>}
                {isOpen && (shop.may('manage') || shop.may('quality')) && <Answer label="What did you find in bags, racks and machines?" onSend={async (answer) => change(await api(`${shop.path}/claims/${one.id}/answer`, claimsSchema, { body: { answer }, method: 'POST' }))} />}
              </Box>
            )
          })}
        </>
      ) : <Empty icon={ClipboardList}>No complaints.</Empty>}
    </Loaded>
  )
}
