import { useState } from 'react'
import { b2bSettingsSchema, type B2bSettings } from '@shared/contracts/b2b'
import { ActionError, box, button, Field, Panel, Switch, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'
import { Rupees } from './parts'

const fetchSettings = () => api('/settings', b2bSettingsSchema)
export type Change = (patch: Partial<B2bSettings>) => void
type Fields = (form: B2bSettings, change: Change) => React.ReactNode

/** Loads the settings, and saves what the fields inside it changed. */
export function SettingsForm({ children }: { children: Fields }) {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Form settings={settings}>{children}</Form>}</LoadState>
}

function Form({ settings, children }: { settings: B2bSettings; children: Fields }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(settings)
  const [isSaved, setSaved] = useState(false)
  const change: Change = (patch) => {
    setSaved(false)
    setForm((now) => ({ ...now, ...patch }))
  }
  const store = () =>
    void run(async () => {
      setForm(await api('/settings', b2bSettingsSchema, { method: 'PUT', body: form }))
      setSaved(true)
    })
  return (
    <div className="space-y-6">
      {children(form, change)}
      <ActionError error={error} />
      <div className="flex items-center gap-4">
        <button type="button" disabled={busy} className={button} onClick={store}>Save settings</button>
        {isSaved && <p role="status" className="text-sm text-emerald-700">Saved. The app shows it the next time it loads.</p>}
      </div>
    </div>
  )
}

export const SettingsPage = () => <SettingsForm>{(form, change) => <Rules form={form} change={change} />}</SettingsForm>

function Rules({ form, change }: { form: B2bSettings; change: Change }) {
  const number = (label: string, key: 'advancePercent' | 'answerHours' | 'payDays' | 'confirmDays' | 'maxSuppliersPerRfq', note: string) => (
    <Field label={label} note={note}>
      <input className={box} type="number" min={1} value={form[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} />
    </Field>
  )
  const toggle = (label: string, key: 'advanceEnabled' | 'onlineEnabled' | 'bankTransferEnabled' | 'buyersNeedApproval') => (
    <div className="flex items-center justify-between gap-4 text-sm font-medium text-slate-700">{label}<Switch on={form[key]} label={label} onChange={(on) => change({ [key]: on })} /></div>
  )
  return (
    <>
      <Panel title="Advance from suppliers" note="It counts for new purchases. The rest is always due when the goods arrive.">
        <div className="space-y-4">
          {toggle('Suppliers pay an advance before we pack', 'advanceEnabled')}
          {form.advanceEnabled && number('Advance in percent', 'advancePercent', 'Of the total with GST. 100 is the whole amount before we pack.')}
        </div>
      </Panel>
      <Panel title="Approval">{toggle('An admin approves new buyers', 'buyersNeedApproval')}</Panel>
      <Panel title="Payment">
        <div className="space-y-4">
          {toggle('Buyers can pay online', 'onlineEnabled')}
          {toggle('Buyers can pay by bank transfer', 'bankTransferEnabled')}
          <Field label="Our bank account" note="Suppliers pay their purchases to it, and buyers who choose a bank transfer. Name, account number, IFSC and bank.">
            <textarea className={box} rows={4} maxLength={500} value={form.bankDetails} onChange={(e) => change({ bankDetails: e.target.value })} />
          </Field>
        </div>
      </Panel>
      <Panel title="Rules">
        <div className="grid gap-4 sm:grid-cols-2">
          {number('Days to confirm a delivery', 'confirmDays', 'If a buyer says nothing in this time, the order is complete and the supplier gets the money.')}
          {number('Hours to answer an order', 'answerHours', 'After this an order that the supplier did not answer is cancelled.')}
          {number('Days to pay', 'payDays', 'After this an accepted order of a buyer that is not paid is cancelled.')}
          {number('Suppliers in one request', 'maxSuppliersPerRfq', 'How many suppliers a buyer can ask at once.')}
          <Rupees label="Smallest withdrawal" value={form.minWithdrawalPaise} onChange={(minWithdrawalPaise) => change({ minWithdrawalPaise })} />
        </div>
      </Panel>
    </>
  )
}
