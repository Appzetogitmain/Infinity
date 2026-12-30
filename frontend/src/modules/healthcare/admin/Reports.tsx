import { useCallback, useState } from 'react'
import { modeNames } from '@shared/contracts/healthcare'
import { healthReportSchema, type HealthReport } from '@shared/contracts/healthcare/admin'
import { rupees } from '../../../admin/kit'
import { Cell, control, Field, Panel, StatCards, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, todayInIndia } from './api'

/** Fees and commission between two days. Figures only: no names of patients. */
export function ReportsPage() {
  const today = todayInIndia()
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
  const [to, setTo] = useState(today)
  const isRight = Boolean(from && to && from <= to)
  const path = `/report?from=${isRight ? from : today}&to=${isRight ? to : today}`
  const state = useLoad(useCallback(() => api(path, healthReportSchema), [path]))
  return (
    <div className="space-y-6">
      <Toolbar note="An appointment counts on the day it was completed. Fees are before coupons.">
        <Field label="From"><input type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} className={control} /></Field>
        <Field label="To"><input type="date" min={from} max={today} value={to} onChange={(e) => setTo(e.target.value)} className={control} /></Field>
      </Toolbar>
      {isRight ? <LoadState {...state}>{(report) => <Report report={report} />}</LoadState> : <p className="text-sm text-slate-500">Choose a start and an end.</p>}
    </div>
  )
}

type Row = { id: string; name: string; note: string } & Pick<HealthReport['totals'], 'appointments' | 'feesPaise' | 'commissionPaise' | 'couponPaise'>

function Figures({ title, column, rows }: { title: string; column: string; rows: Row[] }) {
  const { shown, pager } = usePager(rows)
  return (
    <Panel title={title}>
      <TableCard columns={[column, 'Completed', 'Fees', 'Commission', 'Coupons']} isEmpty={!rows.length} empty="No completed appointments in this time" footer={pager}>
        {shown.map((row) => (
          <tr key={row.id}>
            <Cell className="font-semibold">{row.name}{row.note && <><br /><span className="text-xs font-normal text-slate-500">{row.note}</span></>}</Cell>
            <Cell>{row.appointments}</Cell><Cell>{rupees(row.feesPaise)}</Cell><Cell>{rupees(row.commissionPaise)}</Cell><Cell>{rupees(row.couponPaise)}</Cell>
          </tr>
        ))}
      </TableCard>
    </Panel>
  )
}

function Report({ report: { totals, days, modes, places, providers } }: { report: HealthReport }) {
  return (
    <>
      <StatCards
        stats={[
          { label: 'Fees', value: rupees(totals.feesPaise), tone: 'green' },
          { label: 'Our commission', value: rupees(totals.commissionPaise), tone: 'green' },
          { label: 'Completed appointments', value: totals.appointments },
          { label: 'Customers', value: totals.customers },
          { label: 'Coupons', value: rupees(totals.couponPaise), note: 'Paid by the platform', tone: 'amber' },
          { label: 'Refunds to wallets', value: rupees(totals.refundPaise), tone: 'red' },
          { label: 'Cancelled or rejected', value: totals.cancelled, tone: 'red' },
          { label: 'Did not come', value: totals.noShows, tone: 'red' },
        ]}
      />
      <Figures title="By kind" column="Kind" rows={modes.map((row) => ({ ...row, id: row.mode, name: modeNames[row.mode], note: '' }))} />
      <Figures title="By clinic" column="Clinic" rows={places.map((row) => ({ ...row, note: row.city }))} />
      <Figures title="By doctor or service" column="Doctor or service" rows={providers.map((row) => ({ ...row, note: row.place }))} />
      <Figures title="By day" column="Day" rows={[...days].reverse().map((row) => ({ ...row, id: row.day, name: row.day, note: '' }))} />
    </>
  )
}
