import { useCallback, useState } from 'react'
import { Star } from 'lucide-react'
import { z } from 'zod'
import { planSchema, planInputSchema, reviewSchema, type PlanDto } from '@shared/contracts/fitness'
import { closureInputSchema, closureSchema, earningsSchema, type ClosureDto } from '@shared/contracts/fitness/partner'
import { ActionError, AddButton, box, Cell, Field, Panel, Pill, smallButton, StatCards, Switch, TableCard, Toolbar, useAction, Window } from '../../../admin/look'
import { inForm } from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { dayOf, fullDay, paise, plural, today } from './model'
import { AskWindow, Line, Lines, List, problemsOf, rupees, Two, useVenueApi, type VenueProps } from './parts'

/* ---------- Plans ---------- */

export function PlansPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(() => api('/plans', z.array(planSchema)), [api])
  const state = useLoad(load)
  const [editing, setEditing] = useState<PlanDto | 'new'>()
  return (
    <LoadState {...state}>
      {(plans) => (
        <>
          <List
            rows={plans}
            columns={['Plan', 'Price', 'Joining fee', 'Freeze', 'Rules', 'Status', { label: 'Action', className: 'text-right' }]}
            label="Search by name"
            note="Members keep the plan as they bought it. Changes are for new members."
            empty="Customers can join once you add a plan"
            tools={<AddButton label="Add a plan" onClick={() => setEditing('new')} />}
            words={({ name }) => name}
            cells={(plan) => [
              <Two key="name" top={plan.name} bottom={plural(plan.months, 'month')} />, rupees(plan.pricePaise), plan.joiningFeePaise ? rupees(plan.joiningFeePaise) : '—',
              plan.freezeDays ? plural(plan.freezeDays, 'day') : '—',
              <span key="rules" className="text-xs">{plan.includesClasses ? 'Classes included' : 'Gym only'} · {plan.refundUnused ? 'unused days refunded' : 'no refund after the start'}</span>,
              plan.isActive ? <Pill key="on" tone="green">On sale</Pill> : <Pill key="on">Not sold</Pill>,
              <div key="act" className="text-right"><button type="button" className={smallButton} onClick={() => setEditing(plan)}>Change</button></div>,
            ]}
          />
          {editing && <PlanWindow venue={venue} plan={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} onSaved={state.reload} />}
        </>
      )}
    </LoadState>
  )
}

function PlanWindow({ venue, plan, onClose, onSaved }: VenueProps & { plan: PlanDto | undefined; onClose: () => void; onSaved: () => Promise<void> }) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const [problem, setProblem] = useState<string>()
  const [form, setForm] = useState({
    name: plan?.name ?? '', months: String(plan?.months ?? 1), price: plan ? inForm(plan.pricePaise) : '', fee: inForm(plan?.joiningFeePaise ?? 0), freezeDays: String(plan?.freezeDays ?? 0),
  })
  const [on, setOn] = useState({ includesClasses: plan?.includesClasses ?? false, refundUnused: plan?.refundUnused ?? false, isActive: plan?.isActive ?? true })
  const text = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm((now) => ({ ...now, [key]: e.target.value })), className: box })
  const toggle = (key: keyof typeof on, label: string, note: string) => (
    <div className="flex items-center justify-between gap-4">
      <Two top={label} bottom={note} />
      <Switch on={on[key]} label={label} onChange={(value) => setOn((now) => ({ ...now, [key]: value }))} />
    </div>
  )
  const save = async () => {
    const checked = planInputSchema.safeParse({
      ...on, name: form.name, months: Number(form.months), pricePaise: paise(form.price), joiningFeePaise: paise(form.fee || '0'), freezeDays: Number(form.freezeDays),
    })
    setProblem(Number.isNaN(paise(form.price)) ? 'Enter the price, such as 1499.' : problemsOf(checked.error))
    if (!checked.success) return
    if (await run(async () => { await api(plan ? `/plans/${plan.id}` : '/plans', planSchema, { method: plan ? 'PUT' : 'POST', body: checked.data }); await onSaved() })) onClose()
  }
  return (
    <Window title={plan ? 'Change plan' : 'Add a plan'} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <Field label="Name"><input autoFocus required maxLength={80} placeholder="Quarterly" {...text('name')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Months"><input type="number" required min={1} max={24} {...text('months')} /></Field>
        <Field label="Price for the whole period (₹)"><input required inputMode="decimal" {...text('price')} /></Field>
        <Field label="Joining fee (₹)" note="Only for the first membership."><input inputMode="decimal" {...text('fee')} /></Field>
        <Field label="Days a member can freeze it"><input type="number" min={0} max={180} {...text('freezeDays')} /></Field>
      </div>
      {toggle('includesClasses', 'Includes group classes', 'Members book your classes without paying again.')}
      {toggle('refundUnused', 'Refund unused days', 'A member who stops early gets the unused days back.')}
      {toggle('isActive', 'On sale', 'Off: nobody new can buy it.')}
      <ActionError error={problem ?? error} />
    </Window>
  )
}

/* ---------- Closed days ---------- */

const closuresSchema = z.array(closureSchema)

export function ClosuresPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(() => api('/closures', closuresSchema), [api])
  const state = useLoad(load)
  const [isAdding, setIsAdding] = useState(false)
  const [opening, setOpening] = useState<ClosureDto>()
  const day = today()
  return (
    <div className="space-y-6">
      <Toolbar note="For repairs or a holiday. Every membership lasts longer by the days you are closed, and classes and day passes on these days are cancelled with all money back.">
        <AddButton label="Close for some days" onClick={() => setIsAdding(true)} />
      </Toolbar>
      <LoadState {...state}>
        {(closures) => (
          <TableCard columns={['Closed', 'Reason', 'Status', { label: 'Action', className: 'text-right' }]} isEmpty={!closures.length} empty="No closed days">
            {closures.map((closure) => (
              <tr key={closure.id}>
                <Cell className="font-semibold">{closure.from === closure.to ? fullDay(closure.from) : `${fullDay(closure.from)} to ${fullDay(closure.to)}`}</Cell>
                <Cell>{closure.reason}</Cell>
                <Cell>{closure.to < day ? <Pill>Over</Pill> : closure.from <= day ? <Pill tone="red">Closed now</Pill> : <Pill tone="amber">Planned</Pill>}</Cell>
                <Cell className="text-right">
                  {closure.to >= day && <button type="button" className={smallButton} onClick={() => setOpening(closure)}>{closure.from > day ? 'Take back' : 'Open again'}</button>}
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {isAdding && <CloseWindow venue={venue} onClose={() => setIsAdding(false)} onSaved={state.reload} />}
      {opening && (
        <AskWindow
          title={opening.from > day ? 'Do not close?' : 'Open again today?'} submit={opening.from > day ? 'Take back' : 'Open again'}
          note="Memberships lose the extra days you were not closed. Classes and day passes that were cancelled stay cancelled."
          onClose={() => setOpening(undefined)}
          onSend={async () => {
            await api(`/closures/${opening.id}/end`, closuresSchema, { method: 'POST' })
            await state.reload()
          }}
        />
      )}
    </div>
  )
}

function CloseWindow({ venue, onClose, onSaved }: VenueProps & { onClose: () => void; onSaved: () => Promise<void> }) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [problem, setProblem] = useState<string>()
  const save = async () => {
    const checked = closureInputSchema.safeParse({ from, to: to || from, reason })
    setProblem(problemsOf(checked.error))
    if (!checked.success) return
    if (await run(async () => { await api('/closures', closuresSchema, { method: 'POST', body: checked.data }); await onSaved() })) onClose()
  }
  return (
    <Window title="Close for some days" onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Close and tell customers'} isBlocked={busy}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First closed day"><input autoFocus type="date" required min={today()} value={from} onChange={(e) => setFrom(e.target.value)} className={box} /></Field>
        <Field label="Last closed day" note="Empty is one day."><input type="date" min={from || today()} value={to} onChange={(e) => setTo(e.target.value)} className={box} /></Field>
      </div>
      <Field label="Reason" note="Customers read it."><textarea required rows={3} maxLength={300} placeholder="We are laying a new floor." value={reason} onChange={(e) => setReason(e.target.value)} className={box} /></Field>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">Classes and day passes on these days are cancelled at once and paid back. This cannot be undone.</p>
      <ActionError error={problem ?? error} />
    </Window>
  )
}

/* ---------- Earnings ---------- */

export function EarningsPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(() => api('/earnings', earningsSchema), [api])
  const state = useLoad(load)
  return (
    <LoadState {...state}>
      {(e) => (
        <div className="space-y-6">
          <StatCards
            stats={[
              { label: 'Due to you', value: rupees(e.duePaise), note: 'Infinity pays this by bank or UPI' },
              { label: 'You earned', value: rupees(e.earnedPaise), note: 'After commission' },
              { label: 'Already paid to you', value: rupees(e.paidPaise), note: '' },
              { label: 'Earned in the coming months', value: rupees(e.laterPaise), note: 'Memberships, before commission' },
            ]}
          />
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title="Where it comes from">
              <Lines>
                <Line label="Classes">{rupees(e.classesPaise)}</Line>
                <Line label="Day passes">{rupees(e.dayPassesPaise)}</Line>
                <Line label="Memberships, months that are over">{rupees(e.membershipsPaise)}</Line>
                <Line label={`Commission (now ${inForm(venue.commissionBps)}%)`}>{rupees(-e.commissionPaise)}</Line>
                <Line label="You earned">{rupees(e.earnedPaise)}</Line>
              </Lines>
            </Panel>
            <Panel title="Memberships by plan" note="Before commission.">
              {!e.plans.length && <p className="text-sm text-slate-500">No membership was sold yet.</p>}
              <Lines>
                {e.plans.map((plan) => (
                  <Line key={plan.name} label={`${plan.name} · ${plan.sold} sold${plan.laterPaise ? ` · ${rupees(plan.laterPaise)} later` : ''}`}>{rupees(plan.earnedPaise)}</Line>
                ))}
              </Lines>
            </Panel>
          </div>
          <TableCard columns={['Paid on', 'Amount', 'Reference', 'Note']} isEmpty={!e.payouts.length} empty="No payouts yet">
            {e.payouts.map((payout) => (
              <tr key={payout.id}>
                <Cell>{fullDay(dayOf(payout.createdAt))}</Cell>
                <Cell className="font-semibold">{rupees(payout.amountPaise)}</Cell>
                <Cell>{payout.reference}</Cell>
                <Cell>{payout.note || '—'}</Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}

/* ---------- Ratings ---------- */

export function ReviewsPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(() => api('/reviews', z.array(reviewSchema)), [api])
  const state = useLoad(load)
  return (
    <LoadState {...state}>
      {(reviews) => (
        <Panel title={venue.ratingCount ? `${venue.rating.toFixed(1)} from ${plural(venue.ratingCount, 'rating')}` : 'Not rated yet'} note="Customers can rate a class or a day pass after their visit.">
          <ul className="divide-y divide-slate-100">
            {reviews.map((review) => (
              <li key={`${review.createdAt}-${review.customerName}`} className="space-y-1 py-4 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <span className="font-semibold">{review.customerName}</span>
                  <span className="flex items-center gap-1 font-semibold"><Star className="size-4 fill-amber-400 text-amber-400" /> {review.rating}</span>
                </div>
                {review.comment && <p>{review.comment}</p>}
                <p className="text-xs text-slate-500">{fullDay(dayOf(review.createdAt))}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </LoadState>
  )
}
