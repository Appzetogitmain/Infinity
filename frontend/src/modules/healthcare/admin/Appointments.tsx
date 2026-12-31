import { useCallback, useState } from 'react'
import { z } from 'zod'
import { appointmentSchema, genderNames, healthcareStates, isOnline, modeNames, type AppointmentDto, type HealthcareState } from '@shared/contracts/healthcare'
import { adminHealthWithdrawalSchema, healthReportSchema } from '@shared/contracts/healthcare/admin'
import { rupees, words } from '../../../admin/kit'
import { ActionError, box, Cell, control, Field, Pill, plainButton, SearchBox, smallButton, StatCards, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, canCancel, stateTone, todayInIndia, when } from './api'

const listSchema = z.array(appointmentSchema)
const LIMIT = 200

export function AppointmentsPage() {
  const [status, setStatus] = useState<HealthcareState | ''>('')
  const [date, setDate] = useState('')
  const query = new URLSearchParams({ limit: String(LIMIT) })
  if (status) query.set('status', status)
  if (date) query.set('date', date)
  const path = `/appointments?${query.toString()}`
  const state = useLoad(useCallback(() => api(path, listSchema), [path]))
  return (
    <div className="space-y-6">
      <Toolbar note={`At most ${LIMIT} are shown. This is medical data: every look at this page is recorded in the audit log.`}>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as HealthcareState | '')} className={control}>
          <option value="">Every status</option>
          {healthcareStates.map((one) => <option key={one} value={one}>{words(one)}</option>)}
        </select>
        <input type="date" aria-label="Date of the appointment" value={date} onChange={(e) => setDate(e.target.value)} className={control} />
        {date && <button type="button" className={plainButton} onClick={() => setDate('')}>All dates</button>}
      </Toolbar>
      <LoadState {...state}>{(list) => <List list={list} onDone={state.reload} />}</LoadState>
    </div>
  )
}

const fetchToday = async () => {
  const today = todayInIndia()
  const [list, report, waiting] = await Promise.all([
    api(`/appointments?date=${today}&limit=${LIMIT}`, listSchema), api(`/report?from=${today}&to=${today}`, healthReportSchema),
    api('/withdrawals?status=requested', z.array(adminHealthWithdrawalSchema)),
  ])
  return { list, totals: report.totals, waiting: waiting.length }
}

/** Numbers only: names of patients are on the page Appointments. */
export function DashboardPage() {
  const state = useLoad(fetchToday)
  return (
    <LoadState {...state}>
      {({ list, totals, waiting }) => {
        const count = (...statuses: HealthcareState[]) => list.filter(({ status }) => statuses.includes(status)).length
        return (
          <StatCards
            stats={[
              { label: 'Appointments today', value: list.length },
              { label: 'Waiting for an answer or payment', value: count('requested', 'awaiting_payment'), tone: 'amber' },
              { label: 'Completed today', value: count('completed'), tone: 'green' },
              { label: 'Fees today', value: rupees(totals.feesPaise), note: 'Of completed appointments', tone: 'green' },
              { label: 'Commission today', value: rupees(totals.commissionPaise), tone: 'green' },
              { label: 'Payout requests to answer', value: waiting, note: 'Under Withdrawal Requests', tone: 'amber' },
              { label: 'Cancelled or rejected', value: count('cancelled', 'declined', 'expired'), tone: 'red' },
              { label: 'Did not come', value: count('no_show'), tone: 'red' },
            ]}
          />
        )
      }}
    </LoadState>
  )
}

function List({ list, onDone }: { list: AppointmentDto[]; onDone: () => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const query = search.trim().toLowerCase()
  const rows = list.filter(({ number, place, title, patient }) => `${number} ${place.name} ${title} ${patient.name} ${patient.phone}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = list.find(({ id }) => id === openId)
  return (
    <div className="space-y-4">
      <SearchBox label="Search by number, clinic, doctor, service or patient" value={search} onChange={setSearch} />
      <TableCard columns={['Number', 'When', 'Clinic', 'Doctor or service', 'Patient', 'Fee', 'Status', 'Action']} isEmpty={!rows.length} empty="No appointments found" footer={pager}>
        {shown.map((one) => (
          <tr key={one.id}>
            <Cell className="font-semibold">#{one.number}</Cell>
            <Cell className="whitespace-nowrap">{when(one.startAt)}</Cell>
            <Cell>{one.place.name}</Cell>
            <Cell>{one.title}<br /><span className="text-xs text-slate-500">{modeNames[one.mode]}</span></Cell>
            <Cell>{one.patient.name}<br /><span className="text-xs text-slate-500">{one.patient.phone}</span></Cell>
            <Cell>{rupees(one.feePaise)}</Cell>
            <Cell><Pill tone={stateTone(one.status)}>{words(one.status)}</Pill></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(one.id)}>View</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Details one={open} onClose={() => setOpenId(undefined)} onDone={onDone} />}
    </div>
  )
}

function Details({ one, onClose, onDone }: { one: AppointmentDto; onClose: () => void; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('')
  const { run, busy, error } = useAction()
  const isOpen = canCancel(one.status)
  const cancel = () =>
    run(async () => {
      await api(`/appointments/${one.id}/cancel`, appointmentSchema, { method: 'POST', body: { reason: reason.trim() } })
      await onDone()
      onClose()
    })
  return (
    <Window
      title={`Appointment #${one.number}`}
      note={`${one.place.name} · ${when(one.startAt)}`}
      onClose={onClose}
      {...(isOpen ? { isBlocked: busy || reason.trim().length < 3, onSubmit: () => void cancel(), submit: 'Cancel this appointment' } : {})}
    >
      <p><Pill tone={stateTone(one.status)}>{words(one.status)}</Pill> {one.reason}</p>
      <p>{one.title} · {modeNames[one.mode]}</p>
      <p>Patient {one.patient.name}, {one.patient.age} years{one.patient.gender && `, ${genderNames[one.patient.gender]}`}, {one.patient.phone}</p>
      <p>Fee {rupees(one.feePaise)}{one.couponPaise > 0 && ` after coupon ${one.couponCode} (${rupees(one.couponPaise)})`} · Paid {rupees(one.paidPaise)} · Refunded {rupees(one.refundPaise)} · {one.payBy === 'online' ? 'Pays online' : 'Pays at the clinic'}</p>
      {one.address && <p>Comes to {[one.address.line, one.address.landmark, one.address.city, one.address.pincode].filter(Boolean).join(', ')}</p>}
      {isOnline(one.mode) && one.call && <p>{one.call.isClinicIn ? 'The clinic has joined.' : 'The clinic has not joined yet.'}</p>}
      {isOpen && (
        <Field label="Reason to cancel" note="The patient gets back everything that was paid. Both sides see the reason.">
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      <ActionError error={error} />
    </Window>
  )
}
