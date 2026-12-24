import { useCallback, useState } from 'react'
import { CheckCircle2, Clock, Hash, Loader, MapPin, Phone, RefreshCw, RotateCcw, ShieldAlert, Siren, Trash2, X, type LucideIcon } from 'lucide-react'
import { z } from 'zod'
import {
  SAFETY_PAGE, safetyListSchema, safetyPriorities, safetyReportSchema, safetyStatuses, type SafetyChange, type SafetyPriority, type SafetyReport, type SafetyStatus,
} from '@shared/contracts/grocery/voice'
import { button, card, control, Pill, plainButton, SearchBox, tones, Toolbar, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { mapUrl, queryOf, ServerPager, useEvery, useNewest, useSettled } from './desk'
import { ActionError, api, dateTime, smallButton, useAction, words } from './parts'

const REFRESH_MS = 20_000
const roles: Record<SafetyReport['role'], string> = { customer: 'Customer', partner: 'Seller', driver: 'Delivery partner' }
const priorityTones: Record<SafetyPriority, Tone> = { critical: 'red', high: 'amber', medium: 'blue', low: 'grey' }
const statusTones: Record<SafetyStatus, Tone> = { open: 'amber', in_progress: 'blue', resolved: 'green' }
const bars: Record<SafetyPriority, string> = { critical: 'bg-red-600', high: 'bg-amber-500', medium: 'bg-sky-500', low: 'bg-slate-300' }

const Options = ({ values }: { values: readonly string[] }) =>
  values.map((value) => (
    <option key={value} value={value}>
      {words(value)}
    </option>
  ))

function StatButton({ label, value, icon: Icon, tone, isOn, onClick }: { label: string; value: number; icon: LucideIcon; tone: Tone; isOn: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={isOn} onClick={onClick} className={`${card} flex items-start justify-between p-5 text-left hover:bg-slate-50 ${isOn ? 'ring-2 ring-slate-900' : ''}`}>
      <span>
        <span className="block text-xs font-medium text-slate-500">{label}</span>
        <span className="mt-1 block text-2xl font-bold text-slate-900">{value.toLocaleString('en-IN')}</span>
      </span>
      <span className={`rounded-xl border p-2.5 ${tones[tone]}`}>
        <Icon className="size-5" />
      </span>
    </button>
  )
}

export function SafetyPage() {
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [text, setText] = useState('')
  const search = useSettled(text)
  const query = queryOf({ status, priority, search })
  // Another filter starts at the first page again.
  const [place, setPlace] = useState({ query, page: 1 })
  const page = place.query === query ? place.page : 1
  const fetchReports = useCallback(() => api(`/safety-reports?${query}&page=${page}`, safetyListSchema), [query, page])
  const state = useNewest(fetchReports)
  const { run, busy, error } = useAction()
  useEvery(REFRESH_MS, state.reload)

  const act = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await state.reload()
    })
  const change = (report: SafetyReport, body: SafetyChange) => act(() => api(`/safety-reports/${report.id}`, safetyReportSchema, { method: 'PATCH', body }))
  const remove = (report: SafetyReport) => {
    if (window.confirm('Delete this report? It cannot be brought back.')) act(() => api(`/safety-reports/${report.id}`, z.null(), { method: 'DELETE' }))
  }
  const criticalOpen = () => {
    setPriority('critical')
    setStatus('')
  }
  const isFiltered = Boolean(status || priority || text)

  return (
    <LoadState {...state}>
      {({ reports, total, stats }) => (
        <>
          {stats.criticalOpen > 0 && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <ShieldAlert className="size-6 text-red-600" />
              <p className="flex-1">
                <strong>
                  {stats.criticalOpen} critical {stats.criticalOpen === 1 ? 'report is' : 'reports are'} still open.
                </strong>{' '}
                Someone may be in danger. Handle these first.
              </p>
              <button type="button" className={`${button} bg-red-600 hover:bg-red-700`} onClick={criticalOpen}>
                Show them
              </button>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatButton label="Open" value={stats.open} icon={Clock} tone="amber" isOn={status === 'open'} onClick={() => setStatus(status === 'open' ? '' : 'open')} />
            <StatButton label="In progress" value={stats.inProgress} icon={Loader} tone="blue" isOn={status === 'in_progress'} onClick={() => setStatus(status === 'in_progress' ? '' : 'in_progress')} />
            <StatButton label="Resolved" value={stats.resolved} icon={CheckCircle2} tone="green" isOn={status === 'resolved'} onClick={() => setStatus(status === 'resolved' ? '' : 'resolved')} />
            <StatButton label="Critical & open" value={stats.criticalOpen} icon={Siren} tone="red" isOn={priority === 'critical'} onClick={() => (priority === 'critical' ? setPriority('') : criticalOpen())} />
          </div>
          <Toolbar note="Emergency reports from customers, delivery partners and sellers. Most urgent first. Updates every 20 seconds.">
            <SearchBox value={text} onChange={setText} label="Search message, category or order" />
            <select aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} className={control}>
              <option value="">All priority</option>
              <Options values={safetyPriorities} />
            </select>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={control}>
              <option value="">All status</option>
              <Options values={safetyStatuses} />
            </select>
            {isFiltered && (
              <button
                type="button"
                className={plainButton}
                onClick={() => {
                  setStatus('')
                  setPriority('')
                  setText('')
                }}
              >
                <X className="size-4" /> Clear
              </button>
            )}
            <button type="button" className={plainButton} onClick={() => void state.reload()}>
              <RefreshCw className="size-4" /> Refresh
            </button>
          </Toolbar>
          <ActionError error={error} />
          <div className={`${card} overflow-hidden`}>
            <h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-900">Reports ({total})</h2>
            <ul className="divide-y divide-slate-100">
              {reports.map((report) => (
                <Report key={report.id} report={report} busy={busy} onChange={(body) => change(report, body)} onRemove={() => remove(report)} />
              ))}
            </ul>
            {!reports.length && (
              <p className="px-6 py-20 text-center text-sm text-slate-500">{isFiltered ? 'No reports match. Try clearing a filter.' : 'No safety reports'}</p>
            )}
            <ServerPager page={page} size={SAFETY_PAGE} total={total} noun="reports" onPage={(next) => setPlace({ query, page: next })} />
          </div>
        </>
      )}
    </LoadState>
  )
}

function Report({ report, busy, onChange, onRemove }: { report: SafetyReport; busy: boolean; onChange: (body: SafetyChange) => void; onRemove: () => void }) {
  const isDone = report.status === 'resolved'
  return (
    <li className={`flex ${isDone ? 'bg-slate-50' : report.priority === 'critical' ? 'bg-red-50/50' : ''}`}>
      <span aria-hidden="true" className={`w-1 shrink-0 ${bars[report.priority]} ${isDone ? 'opacity-30' : ''}`} />
      <div className="min-w-0 flex-1 space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill>{roles[report.role]}</Pill>
          <span className="text-sm font-semibold text-slate-900">{report.name || 'No name yet'}</span>
          {report.phone && (
            <a href={`tel:${report.phone}`} className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline">
              <Phone className="size-3" /> {report.phone}
            </a>
          )}
          <span className="ml-auto flex gap-2">
            <Pill tone={priorityTones[report.priority]}>{words(report.priority)}</Pill>
            <Pill tone={statusTones[report.status]}>{words(report.status)}</Pill>
          </span>
        </div>
        <p className="break-words whitespace-pre-wrap text-slate-800">{report.description}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          {report.category && <Pill>{report.category}</Pill>}
          {report.orderNumber && (
            <span className="inline-flex items-center gap-1">
              <Hash className="size-3" /> Order {report.orderNumber}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" /> {dateTime(report.createdAt)}
          </span>
          {report.location && (
            <a href={mapUrl(report.location)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline">
              <MapPin className="size-3" /> View location
            </a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <select aria-label="Change status" value={report.status} disabled={busy} onChange={(e) => onChange({ status: e.target.value as SafetyStatus })} className={smallButton}>
            <Options values={safetyStatuses} />
          </select>
          <select aria-label="Change priority" value={report.priority} disabled={busy} onChange={(e) => onChange({ priority: e.target.value as SafetyPriority })} className={smallButton}>
            <Options values={safetyPriorities} />
          </select>
          <button type="button" disabled={busy} className={`${smallButton} inline-flex items-center gap-1`} onClick={() => onChange({ status: isDone ? 'open' : 'resolved' })}>
            {isDone ? <RotateCcw className="size-3" /> : <CheckCircle2 className="size-3" />}
            {isDone ? 'Reopen' : 'Mark resolved'}
          </button>
          <button type="button" disabled={busy} className={`${smallButton} ml-auto inline-flex items-center gap-1 text-rose-600`} onClick={onRemove}>
            <Trash2 className="size-3" /> Delete
          </button>
        </div>
      </div>
    </li>
  )
}
