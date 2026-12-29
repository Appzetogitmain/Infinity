import { useEffect, useState } from 'react'
import { MapPin, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  hsAdminBookingSchema, hsAdminBookingsSchema, hsAlertsSchema, hsBillSchema, hsNoticesSchema, hsProfessionalsSchema, hsServicesSchema, type HsAdminBooking, type HsBill, type HsProfessional, type HsService,
} from '@shared/contracts/home-services'
import { z } from 'zod'
import {
  ActionError, box, button, Cell, Field, IconButton, Panel, Pill, plainButton, rowButton, SearchBox, smallControl, TableCard, Toolbar, useAction,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, when } from './api'
import { MapBox, type Point } from './Map'

/* ---------- Booking for a customer who calls ---------- */

const fetchDesk = async () => {
  const [services, professionals] = await Promise.all([api('/services', hsServicesSchema), api('/professionals', hsProfessionalsSchema)])
  return { professionals: professionals.filter((p) => p.isActive), services: services.filter((s) => s.isActive) }
}

export function CreateBookingPage() {
  const state = useLoad(fetchDesk)
  return <LoadState {...state}>{(data) => <CreateBooking {...data} />}</LoadState>
}

type Line = { key: string; serviceId: string; name: string; optionIds: string[]; withBase: boolean; quantity: number }
const emptyWhere = { line: '', landmark: '', city: '', pincode: '' }

function CreateBooking({ services, professionals }: { services: HsService[]; professionals: HsProfessional[] }) {
  const { run, busy, error } = useAction()
  const navigate = useNavigate()
  const [who, setWho] = useState({ phone: '', contactName: '' })
  const [where, setWhere] = useState(emptyWhere)
  const [location, setLocation] = useState<Point>()
  const [lines, setLines] = useState<Line[]>([])
  const [query, setQuery] = useState('')
  const [visit, setVisit] = useState({ day: '', time: '10:00' })
  const [more, setMore] = useState({ couponCode: '', note: '', professionalId: '' })
  const [bill, setBill] = useState<HsBill>()
  // One attempt keeps its key, so a lost answer never books twice. Any change starts a new attempt.
  const [attempt, setAttempt] = useState(() => crypto.randomUUID())
  const touched = <T,>(set: (value: T) => void) => (value: T) => {
    set(value)
    setBill(undefined)
    setAttempt(crypto.randomUUID())
  }
  const changeLines = touched(setLines)
  const wanted = query.trim().toLowerCase()
  const found = !wanted ? [] : services.flatMap((s) => [
    ...(s.pricePaise || s.details.kind === 'consultation' ? [{ key: s.id, serviceId: s.id, name: s.name, optionIds: [], price: s.pricePaise, withBase: true }] : []),
    ...s.details.options.filter((o) => o.isActive).map((o) => ({ key: `${s.id}:${o.id}`, serviceId: s.id, name: `${s.name}: ${o.title}`, optionIds: [o.id], price: o.pricePaise, withBase: false })),
  ]).filter((r) => r.name.toLowerCase().includes(wanted)).slice(0, 12)

  const items = lines.map(({ serviceId, optionIds, withBase, quantity }) => ({ minutes: 0, optionIds, quantity, serviceId, withBase }))
  const order = { couponCode: more.couponCode, items, phone: who.phone }
  const quote = () => run(async () => setBill(await api('/quote', hsBillSchema, { body: { ...order, location: location ?? null }, method: 'POST' })))
  const book = () =>
    run(async () => {
      if (!bill) return
      await api('/bookings', hsAdminBookingSchema, {
        body: {
          ...order, contactName: who.contactName, address: { label: 'Home', ...where, location }, note: more.note, professionalId: more.professionalId || null,
          // The clock of India, wherever the admin sits.
          scheduledAt: new Date(`${visit.day}T${visit.time}:00+05:30`).toISOString(), expectedTotalPaise: bill.totalPaise,
        },
        headers: { 'Idempotency-Key': attempt }, method: 'POST',
      })
      navigate('/admin/modules/home-services/bookings')
    })
  const input = (label: string, value: string, set: (value: string) => void, extra: object = {}) => (
    <Field label={label}>
      <input className={box} value={value} onChange={(e) => set(e.target.value)} {...extra} />
    </Field>
  )

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        void (bill ? book() : quote())
      }}
    >
      <Panel title="1. Customer" note="Someone who has never used the app gets an account with this number, and sees the booking there after logging in.">
        <div className="grid gap-4 sm:grid-cols-2">
          {input('Phone number', who.phone, (phone) => touched(setWho)({ ...who, phone: phone.replace(/\D/g, '') }), { inputMode: 'numeric', maxLength: 10, pattern: '[6-9][0-9]{9}', required: true })}
          {input('Name', who.contactName, (contactName) => touched(setWho)({ ...who, contactName }), { maxLength: 80, minLength: 2, required: true })}
        </div>
      </Panel>
      <Panel title="2. Services">
        <SearchBox label="Search a service or option" value={query} onChange={setQuery} />
        <ul className="mt-2 divide-y divide-slate-100">
          {found.map(({ price, ...r }) => (
            <li key={r.key} className="flex items-center justify-between py-2 text-sm">
              <span>{r.name} · {rupees(price)}</span>
              <button type="button" className={plainButton} disabled={lines.some((l) => l.key === r.key)} onClick={() => changeLines([...lines, { ...r, quantity: 1 }])}>Add</button>
            </li>
          ))}
        </ul>
        {lines.length > 0 && (
          <ul className="mt-4 space-y-2">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-2 text-sm">
                <span className="flex-1 font-medium text-slate-900">{l.name}</span>
                <input
                  aria-label={`How many of ${l.name}`} className={`${smallControl} w-16`} type="number" min={1} max={10} value={l.quantity}
                  onChange={(e) => changeLines(lines.map((x) => (x === l ? { ...x, quantity: Math.min(10, Math.max(1, Number(e.target.value))) } : x)))}
                />
                <IconButton icon={Trash2} tone="red" label={`Remove ${l.name}`} onClick={() => changeLines(lines.filter((x) => x !== l))} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="3. Address" note="Click the place on the map, then write the address.">
        <MapBox keep dots={location ? [{ ...location, id: 'place', label: 'The visit', tone: 'pick' }] : []} onTap={touched(setLocation)} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {input('House, street and area', where.line, (line) => touched(setWhere)({ ...where, line }), { maxLength: 200, minLength: 3, required: true })}
          {input('Landmark', where.landmark, (landmark) => touched(setWhere)({ ...where, landmark }), { maxLength: 100 })}
          {input('City', where.city, (city) => touched(setWhere)({ ...where, city }), { maxLength: 80, minLength: 2, required: true })}
          {input('Pincode', where.pincode, (pincode) => touched(setWhere)({ ...where, pincode: pincode.replace(/\D/g, '') }), { maxLength: 6, pattern: '[1-9][0-9]{5}', required: true })}
        </div>
      </Panel>
      <Panel title="4. Visit" note="The time has to be one that customers can choose too. The customer pays in cash after the work.">
        <div className="grid gap-4 sm:grid-cols-2">
          {input('Day', visit.day, (day) => touched(setVisit)({ ...visit, day }), { required: true, type: 'date' })}
          {input('Time', visit.time, (time) => touched(setVisit)({ ...visit, time }), { required: true, step: 1800, type: 'time' })}
          {input('Coupon', more.couponCode, (couponCode) => touched(setMore)({ ...more, couponCode: couponCode.toUpperCase() }), { maxLength: 20 })}
          <Field label="Professional" note="Leave it open to offer the visit to those who are online.">
            <select className={box} value={more.professionalId} onChange={(e) => setMore({ ...more, professionalId: e.target.value })}>
              <option value="">Not yet</option>
              {professionals.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.openJobs} open jobs</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-4">{input('Note for the professional', more.note, (note) => touched(setMore)({ ...more, note }), { maxLength: 300 })}</div>
      </Panel>
      {bill && (
        <Panel title="Bill">
          <dl className="space-y-1 text-sm">
            {bill.items.map((i, n) => <Amount key={n} name={`${[i.name, i.options.join(', ')].filter(Boolean).join(': ')} × ${i.quantity}`} paise={i.pricePaise * i.quantity} />)}
            {bill.visitFeePaise > 0 && <Amount name="Visit fee" paise={bill.visitFeePaise} />}
            {bill.planPaise > 0 && <Amount name="Paid by the customer's plan" paise={-bill.planPaise} />}
            {bill.discountPaise > 0 && <Amount name={`Coupon ${bill.couponCode}`} paise={-bill.discountPaise} />}
            <Amount name="Total" paise={bill.totalPaise} strong />
          </dl>
        </Panel>
      )}
      <ActionError error={error} />
      <button type="submit" className={button} disabled={busy || !lines.length || !location}>{bill ? `Book for ${rupees(bill.totalPaise)}` : 'Show the bill'}</button>
      {!location && <p className="text-sm text-slate-500"><MapPin className="inline size-4" /> Choose the place on the map first.</p>}
    </form>
  )
}

const Amount = ({ name, paise, strong = false }: { name: string; paise: number; strong?: boolean }) => (
  <div className={`flex justify-between ${strong ? 'border-t border-slate-200 pt-2 font-bold text-slate-900' : ''}`}>
    <dt>{name}</dt>
    <dd>{paise < 0 ? '−' : ''}{rupees(Math.abs(paise))}</dd>
  </div>
)

/* ---------- Bookings that need another professional ---------- */

const fetchStuck = async () => {
  const [bookings, professionals] = await Promise.all([api('/bookings', hsAdminBookingsSchema), api('/professionals', hsProfessionalsSchema)])
  return { bookings, loadedAt: Date.now(), professionals: professionals.filter((p) => p.isActive) }
}
/** Why a booking is on the list, or nothing when all is well. */
function trouble(b: HsAdminBooking, now: number) {
  const start = Date.parse(b.scheduledAt)
  if (!b.canAssign) return undefined
  if (!b.professional) return b.refusals ? `Refused or given back ${b.refusals} ${b.refusals === 1 ? 'time' : 'times'}` : now - Date.parse(b.createdAt) > 10 * 60_000 ? 'Nobody took it for 10 minutes' : undefined
  return now > start ? 'The professional has not started yet' : undefined
}

export function ReassignPage() {
  const state = useLoad(fetchStuck)
  return (
    <LoadState {...state}>
      {({ bookings, professionals, loadedAt }) => {
        const stuck = bookings.flatMap((b) => {
          const why = trouble(b, loadedAt)
          return why ? [{ b, why }] : []
        })
        return (
          <div className="space-y-6">
            <Toolbar note="Bookings that nobody took, that were given back, or whose professional is late. Choose someone for each.">
              <button type="button" className={plainButton} onClick={() => void state.reload()}>Refresh</button>
            </Toolbar>
            <TableCard columns={['Visit', 'Customer', 'Services', 'Area', 'Problem', 'Professional']} isEmpty={!stuck.length} empty="Every booking has a professional">
              {stuck.map(({ b, why }) => (
                <tr key={b.id}>
                  <Cell className="whitespace-nowrap">{when(b.scheduledAt)}</Cell>
                  <Cell>{b.contactName}<p className="text-xs text-slate-500">{b.phone}</p></Cell>
                  <Cell>{b.bill.items.map((i) => i.name).join(', ')}</Cell>
                  <Cell>{b.address.city} {b.address.pincode}</Cell>
                  <Cell><Pill tone="amber">{why}</Pill></Cell>
                  <Cell><Reassign booking={b} professionals={professionals} reload={state.reload} /></Cell>
                </tr>
              ))}
            </TableCard>
          </div>
        )
      }}
    </LoadState>
  )
}

function Reassign({ booking, professionals, reload }: { booking: HsAdminBooking; professionals: HsProfessional[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [id, setId] = useState('')
  const fits = (p: HsProfessional) => !p.categoryIds.length || booking.bill.items.every((i) => p.categoryIds.includes(i.categoryId))
  const assign = () =>
    run(async () => {
      await api(`/bookings/${booking.id}/assign`, hsAdminBookingSchema, { body: { professionalId: id }, method: 'POST' })
      await reload()
    })
  return (
    <>
      <div className="flex gap-2">
        <select aria-label="Professional" className={smallControl} value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">{booking.professional ? `Now ${booking.professional.name}` : 'Choose…'}</option>
          {professionals.filter((p) => p.id !== booking.professional?.id && fits(p)).map((p) => (
            <option key={p.id} value={p.id}>{p.name} · {p.isOnline ? 'online' : 'offline'} · {p.openJobs} jobs</option>
          ))}
        </select>
        <button type="button" className={`${rowButton} bg-blue-600`} disabled={busy || !id} onClick={() => void assign()}>Assign</button>
      </div>
      <ActionError error={error} />
    </>
  )
}

/* ---------- Emergencies ---------- */

const fetchAlerts = () => api('/alerts', hsAlertsSchema)

export function AlertsPage() {
  const state = useLoad(fetchAlerts)
  const { reload } = state
  const { run, busy, error } = useAction()
  useEffect(() => {
    const timer = setInterval(() => void reload(), 10_000)
    return () => clearInterval(timer)
  }, [reload])
  const close = (id: string) => {
    const note = window.prompt('What was done?')
    if (note === null) return
    void run(async () => {
      await api(`/alerts/${id}`, z.object({ id: z.uuid() }), { body: { note }, method: 'POST' })
      await reload()
    })
  }
  return (
    <LoadState {...state}>
      {(alerts) => {
        const open = alerts.filter((a) => !a.resolvedAt)
        const spots = open.flatMap((a) => (a.location ? [{ ...a.location, id: a.id, label: a.name || a.phone, tone: 'heat' as const }] : []))
        return (
          <div className="space-y-6">
            <Toolbar note="Customers and professionals who pressed the emergency button. Call them at once. The list refreshes every 10 seconds while this page is open." />
            <ActionError error={error} />
            {spots.length > 0 && <MapBox keep dots={spots} />}
            <TableCard columns={['When', 'Who', 'Booking', 'Place', 'State', { label: 'Actions', className: 'text-right' }]} isEmpty={!alerts.length} empty="No emergencies">
              {alerts.map((a) => (
                <tr key={a.id} className={a.resolvedAt ? '' : 'bg-rose-50'}>
                  <Cell className="whitespace-nowrap">{when(a.createdAt)}</Cell>
                  <Cell>
                    <b>{a.name || 'No name'}</b> ({a.role === 'partner' ? 'professional' : 'customer'})
                    <p><a className="text-blue-600 underline" href={`tel:+91${a.phone}`}>{a.phone}</a></p>
                  </Cell>
                  <Cell>{a.bookingId ? `#${a.bookingId.slice(-6).toUpperCase()}` : '—'}</Cell>
                  <Cell>
                    {a.location ? (
                      <a className="text-blue-600 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${a.location.latitude},${a.location.longitude}`}>Show on map</a>
                    ) : 'Not known'}
                  </Cell>
                  <Cell>
                    <Pill tone={a.resolvedAt ? 'green' : 'red'}>{a.resolvedAt ? 'Closed' : 'Open'}</Pill>
                    {a.note && <p className="mt-1 text-xs text-slate-500">{a.note}</p>}
                  </Cell>
                  <Cell>{!a.resolvedAt && <div className="flex justify-end"><button type="button" className={`${rowButton} bg-emerald-600`} disabled={busy} onClick={() => close(a.id)}>Close</button></div>}</Cell>
                </tr>
              ))}
            </TableCard>
          </div>
        )
      }}
    </LoadState>
  )
}

/* ---------- Messages ---------- */

const fetchNotices = () => api('/notices', hsNoticesSchema)
const emptyNotice = { audience: 'customers' as 'customers' | 'professionals', body: '', title: '' }

export function NoticesPage() {
  const state = useLoad(fetchNotices)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(emptyNotice)
  const send = () => {
    if (!window.confirm(`Send this to all ${form.audience === 'customers' ? 'customers who booked here' : 'professionals'}? It cannot be taken back.`)) return
    void run(async () => {
      await api('/notices', z.unknown(), { body: form, method: 'POST' })
      setForm(emptyNotice)
      await state.reload()
    })
  }
  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <Panel title="Send a message" note="It shows under Notifications in the app, and on the phone of those who allow notifications.">
          <div className="space-y-4">
            <Field label="To">
              <select className={box} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as typeof form.audience })}>
                <option value="customers">Customers who booked here before</option>
                <option value="professionals">All professionals</option>
              </select>
            </Field>
            <Field label="Title">
              <input className={box} required minLength={3} maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Message">
              <textarea className={box} required minLength={3} maxLength={300} rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
            <ActionError error={error} />
            <button type="submit" className={button} disabled={busy}>Send</button>
          </div>
        </Panel>
      </form>
      <LoadState {...state}>
        {(rows) => (
          <TableCard columns={['Sent', 'To', 'Message']} isEmpty={!rows.length} empty="No messages yet">
            {rows.map((n) => (
              <tr key={n.id}>
                <Cell className="whitespace-nowrap">{when(n.createdAt)}</Cell>
                <Cell>{n.audience === 'customers' ? 'Customers' : 'Professionals'}</Cell>
                <Cell><b>{n.title}</b><p>{n.body}</p></Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
    </div>
  )
}
