import { useState } from 'react'
import { Coins, Pencil, Trash2 } from 'lucide-react'
import {
  hsAdminTrainingSchema, hsLeavesSchema, hsProfessionalsSchema, hsSettingsSchema, hsWorkersSchema, type HsAdminTraining, type HsProfessional, type HsQuestionInput, type HsSettings, type HsVideoInput,
} from '@shared/contracts/home-services'
import type { z } from 'zod'
import {
  ActionError, AddButton, box, button, Cell, Field, IconButton, Panel, Pill, plainButton, rowButton, smallButton, Switch, TableCard, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, idSchema, save, when } from './api'

/* ---------- Time away ---------- */

const fetchLeaves = () => api('/leaves', hsLeavesSchema)
export function LeavesPage() {
  const state = useLoad(fetchLeaves)
  return <LoadState {...state}>{(rows) => <Leaves rows={rows} reload={state.reload} />}</LoadState>
}
function Leaves({ rows, reload }: { rows: z.infer<typeof hsLeavesSchema>; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const { shown, pager } = usePager(rows)
  const answer = (id: string, approve: boolean) => {
    const note = window.prompt(approve ? 'A note for the professional (can stay empty):' : 'Why not? The professional reads this.')
    if (note === null) return
    void run(async () => {
      await api(`/leaves/${id}`, idSchema, { body: { approve, note }, method: 'POST' })
      await reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note="Professionals ask here to be away. While an approved time runs, they get no new jobs. Whether they need your approval to go offline is under Settings." />
      <ActionError error={error} />
      <TableCard columns={['Asked', 'Professional', 'From', 'Until', 'Reason', 'State', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No requests" footer={pager}>
        {shown.map((l) => (
          <tr key={l.id}>
            <Cell className="whitespace-nowrap">{when(l.createdAt)}</Cell>
            <Cell>{l.professional}<p className="text-xs text-slate-500">{l.phone}</p></Cell>
            <Cell>{when(l.startsAt)}</Cell>
            <Cell>{when(l.endsAt)}</Cell>
            <Cell>{l.reason || '—'}</Cell>
            <Cell>
              <Pill tone={l.status === 'approved' ? 'green' : l.status === 'refused' ? 'red' : 'amber'}>{l.status}</Pill>
              {l.note && <p className="mt-1 text-xs text-slate-500">{l.note}</p>}
            </Cell>
            <Cell>
              {l.status === 'asked' && (
                <div className="flex justify-end gap-2">
                  <button type="button" className={`${rowButton} bg-emerald-600`} disabled={busy} onClick={() => answer(l.id, true)}>Approve</button>
                  <button type="button" className={smallButton} disabled={busy} onClick={() => answer(l.id, false)}>Refuse</button>
                </div>
              )}
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

/* ---------- Helpers ---------- */

const fetchWorkers = () => api('/workers', hsWorkersSchema)
export function WorkersPage() {
  const state = useLoad(fetchWorkers)
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-6">
          <Toolbar note="People who work for a professional. The professional adds them in the Vendor app and sends them to jobs." />
          <TableCard columns={['Name', 'Phone', 'Works for', 'Open jobs', 'State']} isEmpty={!rows.length} empty="No workers yet">
            {rows.map((w) => (
              <tr key={w.id}>
                <Cell className="font-medium text-slate-900">{w.name}</Cell>
                <Cell>{w.phone}</Cell>
                <Cell>{w.professional}</Cell>
                <Cell>{w.jobs}</Cell>
                <Cell><Pill tone={w.isActive ? 'green' : 'grey'}>{w.isActive ? 'Active' : 'Off'}</Pill></Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}

/* ---------- Leaderboard: levels and credits ---------- */

const fetchBoard = async () => {
  const [professionals, settings] = await Promise.all([api('/professionals', hsProfessionalsSchema), api('/settings', hsSettingsSchema)])
  return { professionals, settings }
}
export function LeaderboardPage() {
  const state = useLoad(fetchBoard)
  return <LoadState {...state}>{(data) => <Leaderboard {...data} reload={state.reload} />}</LoadState>
}
function Leaderboard({ professionals, settings, reload }: { professionals: HsProfessional[]; settings: HsSettings; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const ranked = [...professionals].sort((a, b) => b.jobsDone - a.jobsDone || b.rating - a.rating)
  const { shown, start, pager } = usePager(ranked)
  const levelName = (level: number) => settings.levels[level - 1]?.name ?? `Level ${level}`
  const setLevel = (p: HsProfessional, level: number) =>
    run(async () => {
      const { name, phone, categoryIds, isActive, zoneIds } = p
      await save('/professionals', { name, phone, categoryIds, isActive, level, zoneIds }, p.id)
      await reload()
    })
  const give = (p: HsProfessional) => {
    const amount = Number(window.prompt(`${p.name} has ${p.credits} credits. How many to add? A minus takes some away.`))
    if (!amount) return
    void run(async () => {
      await api(`/professionals/${p.id}/credits`, idSchema, { body: { amount, title: amount > 0 ? 'Added by the office' : 'Taken back by the office' }, method: 'POST' })
      await reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note={settings.levelsEnabled ? 'The best professionals first. A level decides the commission.' : 'The best professionals first. Levels are switched off, so they do not change the commission yet.'} />
      <ActionError error={error} />
      <TableCard columns={['#', 'Professional', 'Finished jobs', 'Rating', 'Training', 'Level', 'Credits', 'Subscription']} isEmpty={!ranked.length} empty="No professionals yet" footer={pager}>
        {shown.map((p, i) => (
          <tr key={p.id} className="hover:bg-slate-50/80">
            <Cell className="font-semibold">{start + i + 1}</Cell>
            <Cell className="font-medium text-slate-900">{p.name}<p className="text-xs font-normal text-slate-500">{p.phone}</p></Cell>
            <Cell>{p.jobsDone}</Cell>
            <Cell>{p.rating ? `★ ${p.rating}` : '—'}</Cell>
            <Cell>{p.trainingScore === null ? 'No test yet' : `${p.trainingScore}%`}</Cell>
            <Cell>
              <select aria-label={`Level of ${p.name}`} className={`${smallButton} pr-8`} value={p.level} disabled={busy} onChange={(e) => void setLevel(p, Number(e.target.value))}>
                {[1, 2, 3].map((n) => <option key={n} value={n}>{levelName(n)}</option>)}
              </select>
              {p.earnedLevel !== p.level && <p className="mt-1 text-xs text-amber-700">Their work fits {levelName(p.earnedLevel)}</p>}
            </Cell>
            <Cell><div className="flex items-center gap-1">{p.credits}<IconButton icon={Coins} label={`Give credits to ${p.name}`} disabled={busy} onClick={() => give(p)} /></div></Cell>
            <Cell>{p.subscriptionEndsAt ? `until ${when(p.subscriptionEndsAt)}` : '—'}</Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

/* ---------- Levels, credits, training and offline rules ---------- */

const fetchSettings = () => api('/settings', hsSettingsSchema)
export function LevelsPage() {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Levels settings={settings} reload={state.reload} />}</LoadState>
}
function Levels({ settings, reload }: { settings: HsSettings; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(settings)
  const [saved, setSaved] = useState(false)
  const change = (patch: Partial<HsSettings>) => {
    setSaved(false)
    setForm({ ...form, ...patch })
  }
  const level = (i: number, patch: Partial<HsSettings['levels'][number]>) => change({ levels: form.levels.map((l, at) => (at === i ? { ...l, ...patch } : l)) })
  const tick = (key: 'levelsEnabled' | 'trainingRequired' | 'offlineNeedsApproval', label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form[key]} onChange={(e) => change({ [key]: e.target.checked })} /> {label}</label>
  )
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        void run(async () => {
          await api('/settings', hsSettingsSchema, { body: form, method: 'PUT' })
          await reload()
        }).then(setSaved)
      }}
    >
      <Panel title="Levels" note="Each level has its own commission. You set the level of a professional on the Leaderboard; a good training test can lift it too.">
        {tick('levelsEnabled', 'Use levels for the commission')}
        <div className="mt-4 space-y-3">
          {form.levels.map((l, i) => (
            <div key={i} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
              <Field label={`Level ${i + 1}`}><input className={box} required maxLength={40} value={l.name} onChange={(e) => level(i, { name: e.target.value })} /></Field>
              <Field label="Commission (%)"><input className={box} type="number" min={0} max={90} value={l.commissionPercent} onChange={(e) => level(i, { commissionPercent: Number(e.target.value) })} /></Field>
              <Field label="Finished jobs from"><input className={box} type="number" min={0} value={l.minJobs} onChange={(e) => level(i, { minJobs: Number(e.target.value) })} /></Field>
              <Field label="Rating from"><input className={box} type="number" min={0} max={5} step="0.1" value={l.minRating} onChange={(e) => level(i, { minRating: Number(e.target.value) })} /></Field>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Credits">
        <Field label="Credits for each accepted job" note="0 switches credits off. With a number here, professionals without credits or a subscription can take no jobs: give or sell them some first.">
          <input className={box} type="number" min={0} value={form.creditsPerJob} onChange={(e) => change({ creditsPerJob: Number(e.target.value) })} />
        </Field>
      </Panel>
      <Panel title="Training and time away">
        <div className="space-y-4">
          {tick('trainingRequired', 'No jobs before the training test is passed')}
          <Field label="Right answers needed (%)"><input className={box} type="number" min={1} max={100} value={form.trainingPassPercent} onChange={(e) => change({ trainingPassPercent: Number(e.target.value) })} /></Field>
          {tick('offlineNeedsApproval', 'Going offline needs an approved request')}
        </div>
      </Panel>
      <ActionError error={error} />
      <div className="flex items-center gap-4">
        <button type="submit" className={button} disabled={busy}>Save</button>
        {saved && <p role="status" className="text-sm text-emerald-700">Saved.</p>}
      </div>
    </form>
  )
}

/* ---------- Training ---------- */

const fetchTraining = () => api('/training', hsAdminTrainingSchema)
export function TrainingPage() {
  const state = useLoad(fetchTraining)
  return <LoadState {...state}>{(data) => <Training {...data} reload={state.reload} />}</LoadState>
}
type Open = { kind: 'video'; id?: string; form: HsVideoInput } | { kind: 'question'; id?: string; form: HsQuestionInput }
const emptyVideo: HsVideoInput = { title: '', description: '', url: '', isActive: true, sortOrder: 0 }
const emptyQuestion: HsQuestionInput = { text: '', options: ['', ''], answer: 0, isActive: true, sortOrder: 0 }

function Training({ videos, questions, reload }: HsAdminTraining & { reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<Open>()
  const store = (kind: Open['kind'], form: object, id?: string) =>
    run(async () => {
      await save(kind === 'video' ? '/videos' : '/questions', form, id)
      await reload()
      setOpen(undefined)
    })
  const actions = { label: 'Actions', className: 'text-right' }
  return (
    <div className="space-y-6">
      <Toolbar note="Professionals watch the videos in the Vendor app, then answer the questions. Whoever fails can try again after a day.">
        <AddButton label="Add video" onClick={() => setOpen({ kind: 'video', form: emptyVideo })} />
        <AddButton label="Add question" onClick={() => setOpen({ kind: 'question', form: emptyQuestion })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Video', 'Link', 'Active', actions]} isEmpty={!videos.length} empty="No videos yet">
        {videos.map(({ id, ...v }) => (
          <tr key={id}>
            <Cell className="font-medium text-slate-900">{v.title}<p className="text-xs font-normal text-slate-500">{v.description}</p></Cell>
            <Cell><a className="text-blue-600 underline" href={v.url} target="_blank" rel="noreferrer">Open</a></Cell>
            <Cell><Switch on={v.isActive} label={`${v.title} is active`} disabled={busy} onChange={(isActive) => void store('video', { ...v, isActive }, id)} /></Cell>
            <Cell><div className="flex justify-end"><IconButton icon={Pencil} label={`Edit ${v.title}`} onClick={() => setOpen({ kind: 'video', id, form: v })} /></div></Cell>
          </tr>
        ))}
      </TableCard>
      <TableCard columns={['Question', 'Right answer', 'Active', actions]} isEmpty={!questions.length} empty="No questions yet">
        {questions.map(({ id, ...q }) => (
          <tr key={id}>
            <Cell className="font-medium text-slate-900">{q.text}</Cell>
            <Cell>{q.options[q.answer]}</Cell>
            <Cell><Switch on={q.isActive} label="Question is active" disabled={busy} onChange={(isActive) => void store('question', { ...q, isActive }, id)} /></Cell>
            <Cell><div className="flex justify-end"><IconButton icon={Pencil} label="Edit question" onClick={() => setOpen({ kind: 'question', id, form: q })} /></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.kind === 'video' ? 'Training video' : 'Question of the test'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.kind, open.form, open.id)} isBlocked={busy}>
          {open.kind === 'video' ? (
            <>
              <Field label="Title"><input className={box} required maxLength={80} value={open.form.title} onChange={(e) => setOpen({ ...open, form: { ...open.form, title: e.target.value } })} /></Field>
              <Field label="Link" note="A YouTube link, or any https link to a video."><input className={box} required type="url" value={open.form.url} onChange={(e) => setOpen({ ...open, form: { ...open.form, url: e.target.value } })} /></Field>
              <Field label="Description"><textarea className={box} rows={2} maxLength={500} value={open.form.description} onChange={(e) => setOpen({ ...open, form: { ...open.form, description: e.target.value } })} /></Field>
            </>
          ) : (
            <Question form={open.form} onChange={(form) => setOpen({ ...open, form })} />
          )}
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

function Question({ form, onChange }: { form: HsQuestionInput; onChange: (form: HsQuestionInput) => void }) {
  return (
    <>
      <Field label="Question"><textarea className={box} required rows={2} minLength={5} maxLength={300} value={form.text} onChange={(e) => onChange({ ...form, text: e.target.value })} /></Field>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium text-slate-700">Answers: mark the right one</legend>
        {form.options.map((option, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="radio" name="answer" aria-label={`Answer ${i + 1} is right`} checked={form.answer === i} onChange={() => onChange({ ...form, answer: i })} />
            <input className={box} required maxLength={200} aria-label={`Answer ${i + 1}`} value={option} onChange={(e) => onChange({ ...form, options: form.options.map((o, at) => (at === i ? e.target.value : o)) })} />
            {form.options.length > 2 && (
              <IconButton icon={Trash2} tone="red" label={`Remove answer ${i + 1}`} onClick={() => onChange({ ...form, answer: 0, options: form.options.filter((_, at) => at !== i) })} />
            )}
          </div>
        ))}
        {form.options.length < 6 && <button type="button" className={plainButton} onClick={() => onChange({ ...form, options: [...form.options, ''] })}>Add an answer</button>}
      </fieldset>
    </>
  )
}
