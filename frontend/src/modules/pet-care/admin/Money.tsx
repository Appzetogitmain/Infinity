import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { walkMinutes } from '@shared/contracts/pet-care'
import { petCareSettingsSchema, providerMoneySchema, settingPanels, type PetCareSettings, type ProviderMoney } from '@shared/contracts/pet-care/admin'
import type { SettingField } from '@shared/contracts/pet-care/features'
import { earningsSchema } from '@shared/contracts/pet-care/partner'
import { CancelNumbers } from '../../../admin/cancelCard'
import { ActionError, box, button, Cell, Field, Panel, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, inForm, rupees, toBps, toPaise, Two } from './parts'

const fetchMoney = () => api('/money', z.array(providerMoneySchema))

/** What each partner sold, what we keep of it, and what we still pay. */
export function PayoutsPage() {
  const state = useLoad(fetchMoney)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const found = (state.data ?? []).filter(({ provider: p }) => `${p.name} ${p.ownerName} ${p.phone} ${p.city}`.toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ provider }) => provider.id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Finished work only. Pay by bank or UPI first, then write the payment down here. No money moves from this page.">
            <SearchBox label="Search by partner, phone or city" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard
            columns={['Partner', 'Sold', 'Commission', 'Cash with the partner', 'Paid by us', 'Due', { label: 'Action', className: 'text-right' }]}
            isEmpty={!found.length} empty="No Data Found" emptyNote={search ? 'Nothing matches your search' : 'No partner is approved yet'} footer={pager}
          >
            {shown.map((m) => (
              <tr key={m.provider.id} className="hover:bg-slate-50/80">
                <Cell><Two top={m.provider.name} bottom={`${m.provider.ownerName}, ${m.provider.phone}`} /></Cell>
                <Cell>{rupees(m.soldPaise)}</Cell>
                <Cell>{rupees(m.commissionPaise)}</Cell>
                <Cell>{rupees(m.cashPaise)}</Cell>
                <Cell>{rupees(m.paidPaise)}</Cell>
                <Cell><Two top={rupees(Math.abs(m.duePaise))} bottom={m.duePaise < 0 ? 'The partner owes us' : m.duePaise ? 'We owe the partner' : 'Settled'} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(m.provider.id)}>Payments</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <PayoutWindow money={opened} onClose={() => setOpen(undefined)} onPaid={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function PayoutWindow({ money, onClose, onPaid }: { money: ProviderMoney; onClose: () => void; onPaid: () => Promise<void> }) {
  const { id, name } = money.provider
  const load = useCallback(() => api(`/providers/${id}/money`, earningsSchema), [id])
  const state = useLoad(load)
  const { run, busy, error } = useAction()
  const canPay = money.duePaise >= 100
  const [amount, setAmount] = useState(canPay ? inForm(money.duePaise) : '')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const save = async () => {
    const isDone = await run(async () => {
      await api(`/providers/${id}/payouts`, earningsSchema, { method: 'POST', body: { amountPaise: toPaise(amount), reference, note } })
      await onPaid()
    })
    if (isDone) onClose()
  }
  return (
    <Window
      title={`Payments to ${name}`}
      note={money.duePaise < 0 ? `The partner owes us ${rupees(-money.duePaise)}` : `${rupees(money.duePaise)} is due`}
      onClose={onClose}
      {...(canPay ? { onSubmit: () => void save(), submit: busy ? 'Saving…' : 'Write it down', isBlocked: busy || !amount || reference.trim().length < 3 } : {})}
    >
      {canPay && (
        <>
          <Field label="Amount paid (₹)"><input type="number" min={1} step={0.01} max={money.duePaise / 100} required value={amount} onChange={(e) => setAmount(e.target.value)} className={box} /></Field>
          <Field label="Bank or UPI reference" note="The partner sees it."><input required maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} className={box} /></Field>
          <Field label="Note (optional)"><input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={box} /></Field>
          <ActionError error={error} />
        </>
      )}
      <h3 className="pt-2 text-base font-bold text-slate-900">Paid before</h3>
      <LoadState {...state}>
        {({ payouts }) =>
          payouts.length ? (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {payouts.map((p) => (
                <li key={p.id} className="flex justify-between gap-4 px-4 py-3">
                  <Two top={p.reference} bottom={[dateTime(p.createdAt), p.note].filter(Boolean).join(' · ')} />
                  <span className="font-semibold">{rupees(p.amountPaise)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-500">Nothing was paid yet.</p>
          )
        }
      </LoadState>
    </Window>
  )
}

/* ---------- Settings ---------- */

const fetchSettings = () => api('/settings', petCareSettingsSchema)

/** On Global > Settings > Cancellation Rules. */
export function PetCareCancellation() {
  const state = useLoad(fetchSettings)
  return (
    <LoadState {...state}>
      {(s) => (
        <CancelNumbers
          title="Pet Care"
          note="A change also counts for bookings that were already made. Clinics and groomers set their own late fee."
          rules={[
            { name: 'hours', label: 'Visits, walks and trips: free until (hours before)', value: s.freeCancelHours, max: 168 },
            { name: 'walkFee', label: 'Kept from a late walk (₹)', value: inForm(s.walkVisitFeePaise), max: 100_000, step: 0.01 },
            { name: 'transportFee', label: 'Kept from a late transport trip (₹)', value: inForm(s.transport.cancelFeePaise), max: 10_000, step: 0.01 },
            { name: 'stayDays', label: 'Boarding and daycare: free until (days before)', value: s.stayFreeCancelDays, max: 60, note: 'Later, one night or day is kept.' },
            { name: 'sittingDays', label: 'Pet sitting: free until (days before)', value: s.sitting.freeCancelDays, max: 60, note: 'Later, one visit is kept.' },
          ]}
          onSave={async (typed) => {
            // Read again first, so what was changed on the Pet Care settings page is kept.
            const now = await fetchSettings()
            return api('/settings', petCareSettingsSchema, {
              method: 'PUT',
              body: {
                ...now,
                freeCancelHours: Number(typed('hours')),
                walkVisitFeePaise: toPaise(typed('walkFee')),
                stayFreeCancelDays: Number(typed('stayDays')),
                transport: { ...now.transport, cancelFeePaise: toPaise(typed('transportFee')) },
                sitting: { ...now.sitting, freeCancelDays: Number(typed('sittingDays')) },
              },
            })
          }}
        />
      )}
    </LoadState>
  )
}
const Num = ({ label, name, value, note, ...limits }: { label: string; name: string; value: string | number; note?: string; min?: number; max?: number; step?: number }) => (
  <Field label={label} note={note}>
    <input name={name} type="number" required min={0} step={1} defaultValue={value} className={box} {...limits} />
  </Field>
)
const grid = 'grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3'
const money = { max: 100_000, step: 0.01 }

function readForm(data: FormData): PetCareSettings {
  const text = (name: string) => String(data.get(name) ?? '')
  const count = (name: string) => Number(text(name))
  const walk = (minutes: number) => ({ pricePaise: toPaise(text(`price${minutes}`)), extraPetPaise: toPaise(text(`extra${minutes}`)) })
  return petCareSettingsSchema.parse({
    commissionBps: toBps(text('commission')), replyMinutes: count('reply'), walkSearchMinutes: count('search'), freeCancelHours: count('freeCancel'),
    bookAheadDays: count('ahead'), keepRouteDays: count('keepRoute'), walkVisitFeePaise: toPaise(text('walkFee')),
    stayReplyHours: count('stayReply'), stayPayHours: count('stayPay'), stayFreeCancelDays: count('stayFree'), updateDueHour: count('updateDue'),
    updateAlarmHour: count('updateAlarm'), pickupGraceMinutes: count('grace'),
    ...Object.fromEntries(
      settingPanels.map(({ key, fields }) => [key, Object.fromEntries(fields.map((field) => [field.key, (field.kind === 'count' ? count : (name: string) => toPaise(text(name)))(`${key}.${field.key}`)]))])
    ),
    walkPrices: Object.fromEntries(walkMinutes.map((minutes) => [minutes, walk(minutes)])),
  })
}

export function SettingsPage() {
  const state = useLoad(fetchSettings)
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setIsSaved(await run(async () => state.setData(await api('/settings', petCareSettingsSchema, { method: 'PUT', body: readForm(data) }))))
  }
  return (
    <LoadState {...state}>
      {(s) => (
        <form className="space-y-6" onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)}>
          <Toolbar note="New prices count for new bookings and walks. New cancel times also count for those already made.">
            {isSaved && <span role="status" className="text-sm font-medium text-emerald-700">Saved.</span>}
            <button type="submit" disabled={busy} className={button}>{busy ? 'Saving…' : 'Save Settings'}</button>
          </Toolbar>
          <ActionError error={error} />
          <Panel title="Dog Walks" note="Every walker gets the same price. A walk with a price of 0 is not offered.">
            <div className={grid}>
              {walkMinutes.map((minutes) => (
                <div key={minutes} className="space-y-4">
                  <Num label={`${minutes} minutes (₹)`} name={`price${minutes}`} value={inForm(s.walkPrices[minutes].pricePaise)} {...money} />
                  <Num label={`Each extra dog, ${minutes} minutes (₹)`} name={`extra${minutes}`} value={inForm(s.walkPrices[minutes].extraPetPaise)} {...money} />
                </div>
              ))}
              <Num label="Kept when cancelled late (₹)" name="walkFee" value={inForm(s.walkVisitFeePaise)} {...money} note="Of what was paid. Clinics and groomers set their own." />
              <Num label="Look for a walker (minutes)" name="search" value={s.walkSearchMinutes} min={1} max={1440} note="After that the walk ends and costs nothing." />
              <Num label="Keep the route (days)" name="keepRoute" value={s.keepRouteDays} min={1} max={365} note="Then the places on the way are deleted." />
            </div>
          </Panel>
          <Panel title="Bookings">
            <div className={grid}>
              <Num label="Commission (%)" name="commission" value={inForm(s.commissionBps)} max={100} step={0.01} note="For partners who register from now on. Change others under All Partners." />
              <Num label="Time to answer (minutes)" name="reply" value={s.replyMinutes} min={1} max={1440} note="A partner who does not answer declines." />
              <Num label="Free cancelling until (hours before)" name="freeCancel" value={s.freeCancelHours} max={168} />
              <Num label="Book at most ahead (days)" name="ahead" value={s.bookAheadDays} min={1} max={365} />
            </div>
          </Panel>
          {settingPanels.map(({ key, title, fields }) => (
            <Panel key={key} title={title}>
              <div className={grid}>
                {fields.map((field: SettingField) => {
                  const value = (s[key] as Record<string, number>)[field.key]!
                  const { min, max } = field
                  // Amounts and percents are kept as whole hundredths.
                  const limits = field.kind === 'count' ? {} : { step: 0.01, max: field.kind === 'percent' ? 100 : 100_000 }
                  return (
                    <Num
                      key={field.key} label={field.label} name={`${key}.${field.key}`} value={field.kind === 'count' ? value : inForm(value)} note={field.note}
                      {...limits} {...(min === undefined ? {} : { min })} {...(max === undefined ? {} : { max })}
                    />
                  )
                })}
              </div>
            </Panel>
          ))}
          <Panel title="Boarding & Daycare" note="Partners set the price of a night or day and the fee for a late pickup.">
            <div className={grid}>
              <Num label="Time to answer (hours)" name="stayReply" value={s.stayReplyHours} min={1} max={72} note="A partner who does not answer declines." />
              <Num label="Time to pay (hours)" name="stayPay" value={s.stayPayHours} min={1} max={72} note="After that the space is free again." />
              <Num label="Free cancelling until (days before)" name="stayFree" value={s.stayFreeCancelDays} max={60} note="Later, one night or day is kept." />
              <Num label="Daily update due at (hour)" name="updateDue" value={s.updateDueHour} min={6} max={23} note="18 is 6 in the evening. The partner sees it from then on." />
              <Num label="Our team is told at (hour)" name="updateAlarm" value={s.updateAlarmHour} min={6} max={23} />
              <Num label="Late pickup after (minutes)" name="grace" value={s.pickupGraceMinutes} max={600} note="Counted from the closing time." />
            </div>
          </Panel>
        </form>
      )}
    </LoadState>
  )
}
