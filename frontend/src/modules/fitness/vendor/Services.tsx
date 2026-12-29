import { useCallback, useState } from 'react'
import { z } from 'zod'
import { bookingSchema, kindNames } from '@shared/contracts/fitness'
import { cardNames, dashboardFor, groupOf, reportSchema, serviceIds, serviceNames, setupInputSchema, setupSchema, suggestedServices, tabIds, type ServiceId, type SetupDto } from '@shared/contracts/fitness/services'
import { ActionError, box, button, Field, Panel, Pill, plainButton, smallButton, Switch, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ReportsPage as Reports } from '../admin/Services'
import { dayOf, paise, showDay, showTime } from './model'
import { AskWindow, List, rupees, StatusPill, Two, useVenueApi, type VenueProps } from './parts'

const brings: Record<ReturnType<typeof groupOf>, string> = {
  membership: 'Plans, members and check-in', classes: 'Timetable, batches and class lists', appointments: 'Trainers, requests and packages', courts: 'Courts by the hour',
}
const tabNames: Record<(typeof tabIds)[number], string> = { home: 'Home', classes: 'Classes', calendar: 'Calendar', door: 'Check-in', sessions: 'Sessions', members: 'Members', clients: 'Clients', bookings: 'Bookings', more: 'More' }

const isLive = ({ isOn, approvalStatus }: SetupDto['services'][number]) => isOn && approvalStatus !== 'rejected'
export const liveServices = (setup: SetupDto) => setup.services.filter(isLive).map(({ service }) => service)
function State({ saved }: { saved: SetupDto['services'][number] }) {
  const { approvalStatus, missing, rejectionReason } = saved
  return (
    <>
      <Pill tone={approvalStatus === 'approved' ? (missing ? 'blue' : 'green') : approvalStatus === 'pending' ? 'amber' : 'red'}>{approvalStatus === 'approved' ? (missing ? 'Set it up' : 'Customers can see it') : approvalStatus === 'pending' ? 'Waits for approval' : 'Not approved'}</Pill>
      {(rejectionReason || missing) && <span className="block text-xs text-slate-500">{rejectionReason || missing}</span>}
    </>
  )
}

/** An approved business has a switch for each service: an approved one is on or off at once, a new one goes to an admin first. */
function Switches({ venue, setup, onChanged }: VenueProps & { setup: SetupDto; onChanged: () => Promise<unknown> }) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const [asked, setAsked] = useState<ServiceId>()
  const flip = async (service: ServiceId, isOn: boolean) => {
    await api(`/services/${service}`, setupSchema, { body: { isOn }, method: 'PUT' })
    await onChanged()
  }
  return (
    <Panel title="Your services" note="A new service goes to our team for verification. Customers see it once it is approved and set up.">
      <ActionError error={error} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {serviceIds.map((id) => {
          const saved = setup.services.find(({ service }) => service === id)
          return (
            <div key={id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div className="space-y-1">
                <p className="font-semibold text-slate-900">{serviceNames[id]}</p>
                <p className="text-xs text-slate-500">{brings[groupOf(id)]}</p>
                {saved && (saved.isOn || saved.approvalStatus === 'rejected') && <State saved={saved} />}
              </div>
              <Switch on={saved !== undefined && isLive(saved)} label={serviceNames[id]} disabled={busy} onChange={(on) => (on ? void run(() => flip(id, true)) : setAsked(id))} />
            </div>
          )
        })}
      </div>
      {asked && (
        <AskWindow title={`Switch off ${serviceNames[asked]}?`} note="New sales stop at once. Bookings, memberships, money and history stay, and you can switch it on again." submit="Switch Off" onClose={() => setAsked(undefined)} onSend={() => flip(asked, false)} />
      )}
    </Panel>
  )
}

/** The same choice as in the Vendor app: any of the 16 services, all of them, or a few. */
export function ServicesPage({ venue, setup, onSaved }: VenueProps & { setup: SetupDto; onSaved: () => Promise<unknown> }) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const isNew = !setup.services.length
  const [picked, setChosen] = useState<ServiceId[]>(isNew ? [...suggestedServices[venue.venueType]] : liveServices(setup))
  const hasSwitches = !isNew && venue.approvalStatus === 'approved'
  const chosen = hasSwitches ? liveServices(setup) : picked
  const [workplace, setWorkplace] = useState(setup.workplace)
  const [km, setKm] = useState(String(setup.travelKm || ''))
  const [fee, setFee] = useState(setup.travelFeePaise ? String(setup.travelFeePaise / 100) : '')
  const [problem, setProblem] = useState('')
  const hasAll = chosen.length === serviceIds.length
  const place = chosen.includes('home_training') && workplace === 'venue' ? 'both' : workplace
  const { tabs, cards } = dashboardFor(chosen, 'owner', setup.cards)
  const off = setup.services.filter((one) => isLive(one) && !chosen.includes(one.service))
  const save = async () => {
    const checked = setupInputSchema.safeParse({ cards: setup.cards, services: chosen, travelFeePaise: paise(fee || '0'), travelKm: place === 'venue' ? 0 : Number(km || 0), workplace: place })
    setProblem(checked.success ? '' : checked.error.issues[0]!.message)
    if (checked.success) {
      await run(async () => {
        await api('/setup', setupSchema, { body: checked.data, method: 'PUT' })
        await onSaved()
      })
    }
  }
  return (
    <div className="space-y-6">
      {hasSwitches ? <Switches venue={venue} setup={setup} onChanged={onSaved} /> : <Panel title="Which services do you provide?" note="Choose as many as you like" action={<button type="button" className={plainButton} onClick={() => setChosen(hasAll ? [] : [...serviceIds])}>{hasAll ? 'Deselect all' : 'Select all'}</button>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {serviceIds.map((id) => {
            const saved = setup.services.find(({ service }) => service === id)
            return (
              <label key={id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 has-checked:border-blue-500 has-checked:bg-blue-50/50">
                <input type="checkbox" checked={chosen.includes(id)} onChange={() => setChosen((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))} className="mt-1 size-4" />
                <span className="space-y-1">
                  <span className="block font-semibold text-slate-900">{serviceNames[id]}</span>
                  <span className="block text-xs text-slate-500">{brings[groupOf(id)]}</span>
                  {saved?.isOn && <State saved={saved} />}
                </span>
              </label>
            )
          })}
        </div>
      </Panel>}
      <Panel title="Where do you work?">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Place">
            <select value={place} onChange={(e) => setWorkplace(e.target.value as typeof workplace)} className={box}>
              <option value="venue">At my place</option>
              <option value="home">At the customer&apos;s home</option>
              <option value="both">Both</option>
            </select>
          </Field>
          {place !== 'venue' && <Field label="How far you travel (km)"><input type="number" min={1} max={100} value={km} onChange={(e) => setKm(e.target.value)} className={box} /></Field>}
          {place !== 'venue' && <Field label="Travel fee for each visit (₹)"><input type="number" min={0} step={0.01} value={fee} onChange={(e) => setFee(e.target.value)} className={box} /></Field>}
        </div>
      </Panel>
      <Panel title="Your dashboard in the Vendor app" note="It follows from your services">
        <p className="text-sm text-slate-600">Tabs: {tabs.map((id) => tabNames[id]).join(', ')}</p>
        <p className="mt-1 text-sm text-slate-600">Home: {cards.map((id) => cardNames[id]).join(', ')}</p>
      </Panel>
      {off.length > 0 && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">New sales of {off.map(({ service }) => serviceNames[service]).join(', ')} stop. Bookings, memberships, money and history stay, and you can switch it on again.</p>}
      <ActionError error={problem || error} />
      <button type="button" className={button} disabled={busy || !chosen.length} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
    </div>
  )
}

/** Everything that is booked. Requests are answered here too. */
export function BookingsPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(() => api('/bookings', z.array(bookingSchema)), [api])
  const state = useLoad(load)
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ action: 'decline' | 'cancel'; id: string }>()
  const post = async (path: string, body?: object) => {
    await api(path, bookingSchema, { body, method: 'POST' })
    await state.reload()
  }
  return (
    <LoadState {...state}>
      {(bookings) => (
        <div className="space-y-6">
          <ActionError error={error} />
          <List
            rows={[...bookings].sort((a, b) => Number(b.status === 'requested') - Number(a.status === 'requested'))}
            columns={['Customer', 'What', 'When', 'Price', 'Status', { label: 'Action', className: 'text-right' }]}
            label="Search by customer, phone or name"
            note="Requests come first. Start and finish a session in the Vendor app."
            empty="No bookings yet"
            words={(one) => `${one.customer.name} ${one.customer.phone} ${one.session?.name ?? 'Day pass'}`}
            cells={(one) => [
              <Two key="c" top={one.customer.name} bottom={one.customer.phone} />, <Two key="w" top={one.session?.name ?? 'Day pass'} bottom={one.extra?.address || (one.session ? kindNames[one.session.category] : '')} />,
              `${showDay(dayOf(one.startsAt))}, ${showTime(one.startsAt)}`, one.totalPaise ? rupees(one.totalPaise) : one.extra?.packageId ? 'Package' : one.usesMembership ? 'Membership' : 'Free', <StatusPill key="s" value={one.status} />,
              <div key="a" className="flex justify-end gap-2">
                {one.status === 'requested' && <button type="button" disabled={busy} className={smallButton} onClick={() => void run(() => post(`/bookings/${one.id}/accept`))}>Accept</button>}
                {one.status === 'requested' && <button type="button" className={smallButton} onClick={() => setOpen({ action: 'decline', id: one.id })}>Decline</button>}
                {['confirmed', 'awaiting_payment', 'waitlisted'].includes(one.status) && <button type="button" className={smallButton} onClick={() => setOpen({ action: 'cancel', id: one.id })}>Cancel</button>}
              </div>,
            ]}
          />
          {open && (
            <AskWindow
              asks
              title={open.action === 'decline' ? 'Decline this request?' : 'Cancel this booking?'}
              note={open.action === 'decline' ? 'The customer reads your reason. Nothing was paid.' : 'The customer reads your reason and gets everything back.'}
              submit={open.action === 'decline' ? 'Decline' : 'Cancel and Refund'}
              onClose={() => setOpen(undefined)}
              onSend={(reason) => post(`/bookings/${open.id}/${open.action}`, { reason })}
            />
          )}
        </div>
      )}
    </LoadState>
  )
}

export function ReportsPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback((path: string) => api(path, reportSchema), [api])
  return <Reports load={load} />
}
