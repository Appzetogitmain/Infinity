import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { categoryNames, categories, planSchema, sessionSchema } from '@shared/contracts/fitness'
import { slotSchema } from '@shared/contracts/fitness/resources'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import {
  batchInputSchema, batchRosterSchema, batchSchema, couponInputSchema, couponSchema, groupOf, offerInputSchema, offerSchema, offlineSaleInputSchema, offlineSaleSchema, reportSchema, roleNames, serviceNames, serviceOf, staffInputSchema, staffSchema,
} from '@shared/contracts/fitness/services'
import type { BatchDto, CouponDto, OfferDto, ServiceId } from '@shared/contracts/fitness/services'
import { weekdayNames } from '@shared/contracts/fitness/resources'
import { IndianRupee, Layers, Package, Plus, TicketPercent, Users } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Segment, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { Form, typed } from './Form'
import { nextDays, plural, rupees, showDate, showDay, showTime } from './model'
import { useResources } from './Resources'

/** What a venue sells besides plans and the timetable, and how: packages, batches, coupons, staff, the desk and reports. */

type Props = { venue: OwnedVenueDto; services: readonly ServiceId[]; onBack: () => void; startNew?: boolean }
const pathOf = (venue: OwnedVenueDto) => `/fitness/partner/venues/${venue.id}`

/** A page with a list that comes from the server. */
function ListPage<T extends z.ZodType>({ title, intro, path, schema, icon, empty, add, onAdd, onBack, children }: {
  title: string; intro: string; path: string; schema: T; icon: LucideIcon; empty: string; add?: string; onAdd?: () => void; onBack: () => void
  children: (one: z.infer<T>, reload: () => Promise<unknown>) => ReactNode
}) {
  const load = useCallback(() => api(path, z.array(schema)), [path, schema])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title={title}>
      <Text tone="muted">{intro}</Text>
      {add && onAdd && <Button icon={Plus} label={add} onPress={onAdd} />}
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={icon}>{empty}</Empty>}
      {data?.map((one) => children(one as z.infer<T>, reload))}
    </Page>
  )
}

/* ---------- Packages ---------- */

export function OffersPage({ venue, services, onBack, startNew = false }: Props) {
  const [editing, setEditing] = useState<OfferDto | 'new' | undefined>(startNew ? 'new' : undefined)
  const path = `${pathOf(venue)}/offers`
  const can = services.filter((id) => ['classes', 'appointments'].includes(groupOf(id)))
  if (editing) {
    const one = editing === 'new' ? undefined : editing
    return (
      <Form
        fields={[
          { key: 'service', kind: 'choice', label: 'For', options: (one ? [one.service] : can).map((id) => [id, serviceNames[id]]) }, { key: 'name', label: 'Name, such as 12 training sessions' }, { key: 'about', kind: 'long', label: 'About (optional)' },
          { key: 'isTrial', kind: 'toggle', label: 'This is a trial', note: 'One session, once for each customer. It can be free.' }, { key: 'sessions', kind: 'count', label: 'How many sessions', when: ({ isTrial }) => !isTrial },
          { key: 'validDays', kind: 'count', label: 'Days to use them' }, { key: 'price', kind: 'money', label: 'Price (₹)' },
          { key: 'needsAcceptance', kind: 'toggle', label: 'I answer each request first', note: 'The customer pays after you accept.', when: ({ service }) => groupOf(service as ServiceId) === 'appointments' }, { key: 'isActive', kind: 'toggle', label: 'On sale', note: 'Whoever bought it keeps it.' },
        ]}
        initial={one ? { ...one, price: typed.money(one.pricePaise), sessions: String(one.sessions), validDays: String(one.validDays) } as never : { isActive: true, isTrial: false, needsAcceptance: false, service: can[0] ?? '', sessions: '1', validDays: '30' }}
        onBack={() => setEditing(undefined)}
        onSend={async (body) => {
          await api(one ? `${path}/${one.id}` : path, offerSchema, { body, method: one ? 'PUT' : 'POST' })
          setEditing(undefined)
        }}
        schema={offerInputSchema}
        shape={({ price, ...rest }) => ({ ...rest, pricePaise: price, sessions: rest.isTrial ? 1 : rest.sessions })}
        title={one ? 'Change the package' : 'Create a package'}
      />
    )
  }
  return (
    <ListPage add="Create a package" empty="Nothing yet. Sell single sessions, packages, packs of classes and free trials." icon={Package} intro="Customers buy sessions here and book them with your trainers, or in your classes." onAdd={() => setEditing('new')} onBack={onBack} path={path} schema={offerSchema} title="Packages and trials">
      {(one) => (
        <Box key={one.id} onPress={() => setEditing(one)}>
          <Row>
            <Fill>
              <Strong>{one.name}</Strong>
              <Text size="caption" tone="muted">{serviceNames[one.service]} · {plural(one.sessions, 'session')} · {plural(one.validDays, 'day')}</Text>
            </Fill>
            <Tag label={!one.isActive ? 'Not sold' : one.isTrial ? 'Trial' : rupees(one.pricePaise)} tone={one.isActive ? 'success' : 'neutral'} />
          </Row>
        </Box>
      )}
    </ListPage>
  )
}

/* ---------- Batches ---------- */

export function BatchesPage({ venue, services, onBack, startNew = false }: Props) {
  const [isNew, setIsNew] = useState(startNew)
  const [open, setOpen] = useState<string>()
  const { data: resources } = useResources(venue.id)
  const path = `${pathOf(venue)}/batches`
  const kinds = categories.filter((id) => id !== 'gym_slot' && services.includes(serviceOf(id)!))
  const ready = (kind: string) => [['', 'None'] as const, ...(resources ?? []).filter((one) => one.kind === kind && one.isActive && one.approvalStatus === 'approved').map((one) => [one.id, one.name] as const)]
  if (open) return <BatchPage id={open} onBack={() => setOpen(undefined)} venue={venue} />
  if (isNew) {
    return (
      <Form
        fields={[
          { key: 'name', label: 'Name of the batch' }, { key: 'category', kind: 'choice', label: 'What is taught', options: kinds.map((id) => [id, categoryNames[id]]) }, { key: 'about', kind: 'long', label: 'About (optional)' }, { key: 'trainerName', label: 'Trainer, as customers read it' },
          { key: 'trainerId', kind: 'choice', label: 'Take one of your trainers', options: ready('trainer') }, { key: 'spaceId', kind: 'choice', label: 'Court, ground or pool it takes', options: ready('space') },
          { key: 'fromDay', kind: 'day', label: 'First day, such as 04-01-2027' }, { key: 'toDay', kind: 'day', label: 'Last day' }, { key: 'days', kind: 'many', label: 'Weekdays', options: weekdayNames.map((name, i) => [String(i), name]) },
          { key: 'time', kind: 'time', label: 'Starts at (24-hour time)' }, { key: 'length', kind: 'count', label: 'Length in minutes' }, { key: 'capacity', kind: 'count', label: 'Students' }, { key: 'price', kind: 'money', label: 'Fee for the whole batch (₹)' },
        ]}
        initial={{ capacity: '15', category: kinds[0] ?? '', days: ['1', '2', '3', '4', '5'], length: '60', spaceId: '', trainerId: '' }}
        intro="One fee for all dates. Days you are closed are left out."
        onBack={() => setIsNew(false)}
        onSend={async (body) => {
          await api(path, batchSchema, { body, method: 'POST' })
          setIsNew(false)
        }}
        schema={batchInputSchema}
        shape={({ days, length, price, trainerId, spaceId, ...rest }) => ({ ...rest, days: (days as string[]).map(Number), lengthMinutes: length, pricePaise: price, spaceId: spaceId || null, trainerId: trainerId || null })}
        submit="Start the batch"
        title="Start a batch"
      />
    )
  }
  return (
    <ListPage add="Start a batch" empty="No batches yet." icon={Layers} intro="A course with fixed dates. One enrolment reserves every date." onAdd={() => setIsNew(true)} onBack={onBack} path={path} schema={batchSchema} title="Batches">
      {(one) => (
        <Box key={one.id} onPress={() => setOpen(one.id)}>
          <Row>
            <Fill>
              <Strong>{one.name}</Strong>
              <Text size="caption" tone="muted">{showDate(one.startsAt)} · {plural(one.dates.length, 'date')} · {rupees(one.pricePaise)}</Text>
            </Fill>
            <Tag label={one.status === 'cancelled' ? 'Cancelled' : `${one.capacity - one.placesLeft}/${one.capacity}`} tone={one.status === 'cancelled' ? 'danger' : one.placesLeft ? 'success' : 'warning'} />
          </Row>
        </Box>
      )}
    </ListPage>
  )
}

/** The students, and who came on each date. */
function BatchPage({ venue, id, onBack }: { venue: OwnedVenueDto; id: string; onBack: () => void }) {
  const path = `${pathOf(venue)}/batches/${id}`
  const load = useCallback(() => api(path, batchRosterSchema), [path])
  const { data, error, reload } = useLoad(load, 30_000)
  const [chosen, setChosen] = useState<string>()
  const [isEnding, setIsEnding] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, run] = useBusy()
  const say = useSay()
  const post = (address: string, body: object, done = '') =>
    void run(async () => {
      try {
        await api(`${path}/${address}`, batchRosterSchema, { body, method: 'POST' })
        if (done) say(done, 'success')
        setIsEnding(false)
      } catch (e) {
        say(messageOf(e))
      }
      await reload()
    })
  if (!data) return <Page onBack={onBack} title="Batch">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { batch, students } = data
  const today = nextDays(1)[0]!
  const dayOfDate = (one: BatchDto['dates'][number]) => new Date(Date.parse(one.startsAt) + 330 * 60_000).toISOString().slice(0, 10)
  const begun = batch.dates.filter((one) => dayOfDate(one) <= today && one.status === 'scheduled')
  const date = begun.find(({ sessionId }) => sessionId === chosen) ?? begun.at(-1)
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        isEnding && (
          <Sheet onClose={() => setIsEnding(false)} title="End this batch?">
            <Text tone="muted">Every student gets the dates that are still to come back as money.</Text>
            <Input label="Reason" maxLength={300} multiline onChangeText={setReason} value={reason} />
            <Button busy={busy} disabled={reason.trim().length < 3} label="End and refund" onPress={() => post('cancel', { reason }, 'Ended.')} tone="danger" />
          </Sheet>
        )
      }
      title={batch.name}
    >
      <Box>
        <Strong>{batch.capacity - batch.placesLeft} of {batch.capacity} students</Strong>
        <Text tone="muted">{showDate(batch.startsAt)} until {showDate(batch.endsAt)} · {batch.trainerName}</Text>
        <Text size="caption" tone="muted">{batch.dates.map((one) => `${showDay(dayOfDate(one))}${one.status === 'cancelled' ? ' (cancelled)' : ''}`).join(', ')}</Text>
      </Box>
      {begun.length > 0 && <Choices label="Attendance on" onPress={setChosen} options={begun.slice(-10).map((one) => [one.sessionId, showDay(dayOfDate(one))] as const)} value={date?.sessionId} />}
      {students.length === 0 && <Empty icon={Users}>No students yet.</Empty>}
      {students.map((one) => (
        <Box key={one.packageId}>
          <Row>
            <Fill>
              <Strong>{one.name}</Strong>
              <Text size="caption" tone="muted">+91 {one.phone} · came {one.attended}, missed {one.missed}</Text>
            </Fill>
            {one.status === 'awaiting_payment' && <Tag label="Paying now" tone="warning" />}
          </Row>
          {date && one.status !== 'awaiting_payment' && (
            <Segment
              onChange={(mark) => post('marks', { isPresent: mark === 'yes', packageId: one.packageId, sessionId: date.sessionId })}
              options={[['yes', 'Present'], ['no', 'Absent']]}
              value={one.marks[date.sessionId] === undefined ? ('' as 'yes') : one.marks[date.sessionId] ? 'yes' : 'no'}
            />
          )}
        </Box>
      ))}
      {batch.status === 'open' && <Button label="End this batch" onPress={() => setIsEnding(true)} tone="danger" />}
    </Page>
  )
}

/* ---------- Coupons ---------- */

export function CouponsPage({ venue, onBack }: Props) {
  const [editing, setEditing] = useState<CouponDto | 'new'>()
  const path = `${pathOf(venue)}/coupons`
  if (editing) {
    const one = editing === 'new' ? undefined : editing
    return (
      <Form
        fields={[
          { key: 'code', label: 'Code, such as NEWYEAR' }, { key: 'percentBps', kind: 'percent', label: 'Percent off. 0 for a fixed amount.' }, { key: 'amountPaise', kind: 'money', label: 'Amount off (₹), or the most a percentage gives' },
          { key: 'minimumPaise', kind: 'money', label: 'Only from this price (₹)' }, { key: 'fromDay', kind: 'day', label: 'First day' }, { key: 'toDay', kind: 'day', label: 'Last day, such as 31-01-2027' }, { key: 'maxUses', kind: 'count', label: 'How often in all' },
          { key: 'isActive', kind: 'toggle', label: 'Can be used' },
        ]}
        initial={one ? { amountPaise: typed.money(one.amountPaise), code: one.code, fromDay: typed.day(one.fromDay), isActive: one.isActive, maxUses: String(one.maxUses), minimumPaise: typed.money(one.minimumPaise), percentBps: typed.money(one.percentBps), toDay: typed.day(one.toDay) }
          : { fromDay: typed.day(nextDays(1)[0]!), isActive: true, maxUses: '100' }}
        intro="For memberships, packages and batches. The discount comes out of your price, and each customer can use it once."
        onBack={() => setEditing(undefined)}
        onSend={async (body) => {
          await api(one ? `${path}/${one.id}` : path, couponSchema, { body, method: one ? 'PUT' : 'POST' })
          setEditing(undefined)
        }}
        schema={couponInputSchema}
        title={one ? one.code : 'Add a coupon'}
      />
    )
  }
  return (
    <ListPage add="Add a coupon" empty="No coupons yet." icon={TicketPercent} intro="Codes your customers can type before they pay." onAdd={() => setEditing('new')} onBack={onBack} path={path} schema={couponSchema} title="Offers and coupons">
      {(one) => (
        <Box key={one.id} onPress={() => setEditing(one)}>
          <Row>
            <Fill>
              <Strong>{one.code}</Strong>
              <Text size="caption" tone="muted">{one.percentBps ? `${one.percentBps / 100}% off${one.amountPaise ? `, at most ${rupees(one.amountPaise)}` : ''}` : `${rupees(one.amountPaise)} off`} · until {showDay(one.toDay)}</Text>
            </Fill>
            <Tag label={one.isActive ? `${one.used}/${one.maxUses} used` : 'Off'} tone={one.isActive ? 'success' : 'neutral'} />
          </Row>
        </Box>
      )}
    </ListPage>
  )
}

/* ---------- Staff ---------- */

const roleNotes = { accountant: 'Payments, offline sales and reports', manager: 'Everything except money and services', receptionist: 'Check-in, bookings and sales at the desk', trainer: 'Their own classes, sessions and clients who share' }
export function StaffPage({ venue, onBack }: Props) {
  const [isNew, setIsNew] = useState(false)
  const { data: resources } = useResources(venue.id)
  const say = useSay()
  const [busy, run] = useBusy()
  const path = `${pathOf(venue)}/staff`
  if (isNew) {
    return (
      <Form
        fields={[
          { key: 'name', label: 'Name' }, { key: 'phone', kind: 'phone', label: 'Phone they log in with' }, { key: 'role', kind: 'choice', label: 'What they do', options: Object.keys(roleNotes).map((id) => [id, roleNames[id as keyof typeof roleNotes]]) },
          { key: 'resourceId', kind: 'choice', label: 'Which trainer is this?', options: (resources ?? []).filter(({ kind }) => kind === 'trainer').map(({ id, name }) => [id, name]), when: ({ role }) => role === 'trainer' },
        ]}
        initial={{ role: 'receptionist' }}
        intro="They log in to this app with their own phone and accept the invitation."
        onBack={() => setIsNew(false)}
        onSend={async (body) => {
          await api(path, staffSchema, { body, method: 'POST' })
          setIsNew(false)
        }}
        schema={staffInputSchema}
        shape={(input) => ({ ...input, resourceId: input.resourceId || null })}
        submit="Send the invitation"
        title="Invite someone"
      >
        {({ role }) => <Text tone="muted">{roleNotes[role as keyof typeof roleNotes]}</Text>}
      </Form>
    )
  }
  return (
    <ListPage add="Invite someone" empty="Nobody yet. You do everything yourself." icon={Users} intro="Everyone sees only what their job needs. Add trainers under Courts and trainers first." onAdd={() => setIsNew(true)} onBack={onBack} path={path} schema={staffSchema} title="Trainers and staff">
      {(one, reload) => (
        <Box key={one.id}>
          <Row>
            <Fill>
              <Strong>{one.name}</Strong>
              <Text size="caption" tone="muted">{roleNames[one.role]} · +91 {one.phone}</Text>
            </Fill>
            <Tag label={one.status === 'active' ? 'Active' : 'Invited'} tone={one.status === 'active' ? 'success' : 'warning'} />
          </Row>
          <Link
            danger
            disabled={busy}
            label="Remove"
            onPress={() => void run(async () => {
              await api(`${path}/${one.id}/remove`, z.unknown(), { method: 'POST' }).then(() => say('Removed. They can no longer open this venue.', 'success')).catch((e: unknown) => say(messageOf(e)))
              await reload()
            })}
          />
        </Box>
      )}
    </ListPage>
  )
}

/* ---------- The desk ---------- */

type Kind = 'planId' | 'offerId' | 'batchId' | 'sessionId' | 'slot'
const plansSchema = z.array(planSchema)
const offersSchema = z.array(offerSchema)
const batchesSchema = z.array(batchSchema)
const sessionsSchema = z.array(sessionSchema)
const daySchema = z.object({ slots: z.array(slotSchema) })

/** A sale for cash or the venue's own UPI. The customer sees it once they log in with this phone. */
export function OfflineSale({ venue, services, onBack, onDone, onlyPlans = false }: Omit<Props, 'startNew'> & { onDone: () => void; onlyPlans?: boolean }) {
  const path = pathOf(venue)
  const groups = new Set(services.map(groupOf))
  const kinds = ([['planId', 'Membership', groups.has('membership') || groups.has('classes')], ['sessionId', 'Class', groups.has('classes')], ['slot', 'Court or trainer', groups.has('courts') || services.includes('personal_training')], ['offerId', 'Package', groups.has('classes') || groups.has('appointments')], ['batchId', 'Batch', groups.has('classes')]] as const)
    .filter(([id, , isShown]) => isShown && (!onlyPlans || id === 'planId')).map(([id, name]) => [id, name] as const)
  const [kind, setKind] = useState<Kind>(kinds[0]?.[0] ?? 'planId')
  const [days] = useState(() => nextDays(14))
  const [day, setDay] = useState(days[0]!)
  const [resourceId, setResource] = useState('')
  const { data: resources } = useResources(venue.id)
  const load = useCallback(async (): Promise<{ id: string; name: string; paise: number }[]> => {
    if (kind === 'planId') return (await api(`${path}/plans`, plansSchema)).filter(({ isActive }) => isActive).map(({ id, name, pricePaise, joiningFeePaise }) => ({ id, name: `${name} · ${rupees(pricePaise)}${joiningFeePaise ? ` + ${rupees(joiningFeePaise)} joining` : ''}`, paise: pricePaise + joiningFeePaise }))
    if (kind === 'offerId') return (await api(`${path}/offers`, offersSchema)).filter(({ isActive }) => isActive).map(({ id, name, pricePaise }) => ({ id, name: `${name} · ${rupees(pricePaise)}`, paise: pricePaise }))
    if (kind === 'batchId') return (await api(`${path}/batches`, batchesSchema)).filter(({ status, placesLeft, startsAt }) => status === 'open' && placesLeft && new Date(startsAt) > new Date()).map(({ id, name, pricePaise }) => ({ id, name: `${name} · ${rupees(pricePaise)}`, paise: pricePaise }))
    if (kind === 'sessionId') return (await api(`${path}/sessions?from=${day}&to=${day}`, sessionsSchema)).filter((one) => one.status === 'scheduled' && one.placesLeft && new Date(one.startsAt) > new Date() && !['court', 'training'].includes(one.category)).map((one) => ({ id: one.id, name: `${showTime(one.startsAt)} ${one.name} · ${rupees(one.pricePaise)}`, paise: one.pricePaise }))
    if (!resourceId) return []
    return (await api(`${path}/resources/${resourceId}/day?day=${day}`, daySchema)).slots.filter(({ isFree }) => isFree).map(({ startsAt, pricePaise }) => ({ id: startsAt, name: `${showTime(startsAt)} · ${rupees(pricePaise)}`, paise: pricePaise }))
  }, [day, kind, path, resourceId])
  const { data, error, isLoading } = useLoad(load)
  const [chosen, setChosen] = useState('')
  const item = data?.find(({ id }) => id === chosen)
  const [key] = useState(() => `desk-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const pick = (next: Kind) => {
    setKind(next)
    setChosen('')
  }
  return (
    <Form
      fields={[{ key: 'phone', kind: 'phone', label: 'Phone of the customer' }, { key: 'name', label: 'Name' }, { key: 'method', kind: 'choice', label: 'Paid with', options: [['cash', 'Cash'], ['upi', 'My own UPI']] }, { key: 'note', label: 'Note (optional)' }]}
      initial={{ method: 'cash' }}
      intro="You take the money yourself, so it is not part of an Infinity payout."
      onBack={onBack}
      onSend={async (body) => {
        await api(`${path}/offline-sales`, z.unknown(), { body, headers: { 'Idempotency-Key': key }, method: 'POST' })
        onDone()
      }}
      schema={offlineSaleInputSchema}
      shape={(input) => ({ ...input, expectedTotalPaise: item?.paise, ...(kind === 'slot' ? { slot: item && { resourceId, startsAt: item.id } } : { [kind]: item?.id }) })}
      submit={item ? `Received ${rupees(item.paise)}` : 'Choose what was sold'}
      title={onlyPlans ? 'Add a member' : 'Offline sale'}
    >
      {() => (
        <>
          {kinds.length > 1 && <Choices label="What was sold" onPress={pick} options={kinds} value={kind} />}
          {kind === 'slot' && <Choices label="Court or trainer" onPress={(id) => { setResource(id); setChosen('') }} options={(resources ?? []).filter((one) => one.isActive && one.approvalStatus === 'approved').map((one) => [one.id, one.name] as const)} value={resourceId} />}
          {(kind === 'slot' || kind === 'sessionId') && <Choices label="Day" onPress={(next) => { setDay(next); setChosen('') }} options={days.map((one) => [one, showDay(one)] as const)} value={day} />}
          {isLoading ? <Loading /> : error ? <Text tone="danger">{error}</Text> : data?.length ? <Choices label="Choose" onPress={setChosen} options={data.map(({ id, name }) => [id, name] as const)} value={chosen} /> : <Text tone="muted">{kind === 'slot' && !resourceId ? 'Choose a court or trainer.' : 'Nothing to sell here.'}</Text>}
        </>
      )}
    </Form>
  )
}

export function OfflinePage({ venue, services, onBack, canSell }: Props & { canSell: boolean }) {
  const [isNew, setIsNew] = useState(false)
  if (isNew) return <OfflineSale onBack={() => setIsNew(false)} onDone={() => setIsNew(false)} services={services} venue={venue} />
  return (
    <ListPage {...(canSell ? { add: 'New sale', onAdd: () => setIsNew(true) } : {})} empty="No sales at the desk yet." icon={IndianRupee} intro="Cash and your own UPI. Infinity never pays these out, because you already have the money." onBack={onBack} path={`${pathOf(venue)}/offline-sales`} schema={offlineSaleSchema} title="Offline sales">
      {(one) => (
        <Box key={one.orderId}>
          <Row>
            <Fill>
              <Strong>{one.what}</Strong>
              <Text size="caption" tone="muted">{one.customerName} · {showDate(one.createdAt)}{one.note ? ` · ${one.note}` : ''}</Text>
            </Fill>
            <Tag label={`${rupees(one.amountPaise)} ${one.method === 'cash' ? 'cash' : 'UPI'}`} tone="success" />
          </Row>
        </Box>
      )}
    </ListPage>
  )
}

/* ---------- Reports ---------- */

const spans = [['7', '7 days'], ['30', '30 days'], ['90', '90 days']] as const
export function ReportsPage({ venue, onBack }: Props) {
  const [span, setSpan] = useState<(typeof spans)[number][0]>('30')
  const from = nextDays(1, new Date(), 1 - Number(span))[0]!
  const load = useCallback(() => api(`${pathOf(venue)}/report?from=${from}&to=${nextDays(1)[0]!}`, reportSchema), [from, venue])
  const { data, error, isLoading, reload } = useLoad(load)
  const line = (label: string, value: string) => (
    <Row key={label}>
      <Fill>
        <Text tone="muted">{label}</Text>
      </Fill>
      <Strong>{value}</Strong>
    </Row>
  )
  return (
    <Page onBack={onBack} onRefresh={reload} title="Reports">
      <Segment onChange={setSpan} options={spans} value={span} />
      {isLoading ? <Loading /> : error && !data ? <Failed error={error} onRetry={() => void reload()} /> : data && (
        <>
          <Box>
            {line('Sold online', rupees(data.onlinePaise))}
            {line('Sold at the desk', rupees(data.offlinePaise))}
            {line('Given back', rupees(data.refundPaise))}
          </Box>
          <Box>
            {line('Bookings', String(data.bookings))}
            {line('Cancelled', String(data.cancelled))}
            {line('Did not come', String(data.noShows))}
            {line('Visits', String(data.visits))}
            {line('Places filled', `${data.occupancyBps / 100}%`)}
            {line('New members', String(data.newMembers))}
            {line('Renewals', String(data.renewals))}
          </Box>
          {data.services.length > 0 && (
            <>
              <Heading>By service</Heading>
              <Box>{data.services.map((one) => line(`${one.service} (${one.bookings})`, rupees(one.paise)))}</Box>
            </>
          )}
        </>
      )}
    </Page>
  )
}
