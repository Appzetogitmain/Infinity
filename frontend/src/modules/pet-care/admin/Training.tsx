import { useCallback, useState } from 'react'
import { z } from 'zod'
import { adminProviderSchema } from '@shared/contracts/pet-care/admin'
import { adminPlanSchema, kindPromise, pausedTrainerSchema, planStates, type AdminPlanDto, type PausedTrainer, type PlanState } from '@shared/contracts/pet-care/training'
import { ActionError, Cell, Pill, plainButton, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Facts, has, right, StateFilter } from './Orders'
import { api, dateTime, rupees, Two } from './parts'

const planWords: Record<PlanState, [string, Tone]> = {
  offered: ['Waits for the owner', 'amber'], accepted: ['Waits for the payment', 'amber'], active: ['Lessons going on', 'blue'], done: ['Summary missing', 'amber'], finished: ['Finished', 'green'],
  declined: ['Owner said no', 'grey'], withdrawn: ['Taken back', 'grey'], expired: ['Not answered', 'grey'], cancelled: ['Cancelled', 'red'],
}
const load = async () => {
  const [plans, paused] = await Promise.all([api('/training/plans', z.array(adminPlanSchema)), api('/training/paused', z.array(pausedTrainerSchema))])
  return { plans, paused }
}
const progress = (p: AdminPlanDto) => `${p.used} of ${p.units} lessons finished`

export function TrainingPage() {
  const [status, setStatus] = useState<PlanState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const [ending, setEnding] = useState<string>()
  const state = useLoad(useCallback(() => load(), []))
  const plans = state.data?.plans ?? []
  const paused = state.data?.paused ?? []
  const found = plans.filter((p) => (!status || p.state === status) && has(search, p.pet, p.name, p.trainer.name, p.trainer.phone, p.customer.name, p.customer.phone, p.id))
  const { shown, pager } = usePager(found)
  const opened = plans.find(({ id }) => id === open)
  const trainer = paused.find(({ id }) => id === ending)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Trainers who are hidden now. A report about cruel treatment hides a trainer at once. Look at it, call both sides, and then end the pause here or block the trainer in Partners." />
          <TableCard columns={['Trainer', 'Paused', 'Why', 'Reports', right]} isEmpty={!paused.length} empty="No Data Found" emptyNote="No trainer is paused">
            {paused.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/80">
                <Cell><Two top={t.name} bottom={`${t.phone}, ${t.city}`} /></Cell>
                <Cell>{dateTime(t.pausedAt)}</Cell>
                <Cell>{t.reason}</Cell>
                <Cell>{t.reports.length}</Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setEnding(t.id)}>Look at it</button></Cell>
              </tr>
            ))}
          </TableCard>
          <Toolbar note="The 300 newest training plans, with how each trainer works.">
            <StateFilter value={status} onChange={setStatus} states={planStates.map((one) => [one, planWords[one][0]])} />
            <SearchBox label="Search by pet, trainer, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Plan', 'Pet', 'Customer', 'Trainer', 'Progress', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No plan was written yet'} footer={pager}>
            {shown.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/80">
                <Cell><Two top={p.name} bottom={rupees(p.pricePaise)} /></Cell>
                <Cell>{p.pet}</Cell>
                <Cell><Two top={p.customer.name || 'Customer'} bottom={p.customer.phone} /></Cell>
                <Cell><Two top={p.trainer.name} bottom={p.trainer.phone} />{p.trainer.isPaused && <Pill tone="red">Paused</Pill>}</Cell>
                <Cell><Two top={progress(p)} bottom={`${p.skillsDone} of ${p.skills} skills learned`} /></Cell>
                <Cell><Pill tone={planWords[p.state][1]}>{planWords[p.state][0]}</Pill></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(p.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && (
            <Window wide title={`${opened.name} for ${opened.pet}`} note={`Written ${dateTime(opened.createdAt)}, number ${opened.id}`} onClose={() => setOpen(undefined)}>
              <Pill tone={planWords[opened.state][1]}>{planWords[opened.state][0]}</Pill>
              {/* The goals, the homework and the summary are between the trainer and the owner. */}
              <Facts
                facts={[
                  ['How it is taught', opened.method], ['Promised', kindPromise],
                  ['Trainer', `${opened.trainer.name}, ${opened.trainer.phone}`], ['Customer', `${opened.customer.name}, ${opened.customer.phone}`],
                  ['Price', rupees(opened.pricePaise)], ['Progress', progress(opened)], ['Booked', opened.booked ? String(opened.booked) : ''], ['Missed and used up', opened.missed ? String(opened.missed) : ''],
                  ['Owner came', `${opened.ownerCame} times, at least ${opened.ownerLessons} needed`], ['Skills', `${opened.skillsDone} of ${opened.skills} learned`],
                ]}
              />
            </Window>
          )}
          {trainer && <PausedWindow trainer={trainer} onClose={() => setEnding(undefined)} onDone={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function PausedWindow({ trainer: t, onClose, onDone }: { trainer: PausedTrainer; onClose: () => void; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const end = async () => {
    const isSaved = await run(async () => {
      await api(`/providers/${t.id}/pause`, adminProviderSchema, { method: 'PUT', body: { reason: '' } })
      await onDone()
    })
    if (isSaved) onClose()
  }
  return (
    <Window wide title={t.name} note={`${t.phone}, ${t.city}. Paused ${dateTime(t.pausedAt)}`} onClose={onClose}>
      <Facts facts={[['Why', t.reason]]} />
      <h3 className="font-semibold text-slate-900">Reports about cruel treatment</h3>
      {t.reports.length === 0 && <p className="text-slate-500">There is no such report. Our team paused this trainer for another reason.</p>}
      <ul className="space-y-2">
        {t.reports.map((r) => (
          <li key={r.id} className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">{dateTime(r.createdAt)}, {r.status === 'closed' ? 'closed' : 'still open'}</p>
            <p className="whitespace-pre-line text-slate-900">{r.note || 'Nothing was written.'}</p>
          </li>
        ))}
      </ul>
      <p className="text-slate-600">After the pause customers find this trainer again and can book. Write what was done in Incidents too.</p>
      <ActionError error={error} />
      <button type="button" disabled={busy} className={plainButton} onClick={() => void end()}>{busy ? 'Saving…' : 'End the pause'}</button>
    </Window>
  )
}
