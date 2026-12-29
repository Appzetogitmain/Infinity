import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { b2bSettingsSchema, type B2bSettings } from '@shared/contracts/b2b'
import { ActionError, box, button, Field, IconButton, Panel, Switch, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

const fetchSettings = () => api('/settings', b2bSettingsSchema)
export function SettingsPage() {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Form settings={settings} />}</LoadState>
}

function Form({ settings }: { settings: B2bSettings }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(settings)
  const [isSaved, setSaved] = useState(false)
  const change = (patch: Partial<B2bSettings>) => {
    setSaved(false)
    setForm((now) => ({ ...now, ...patch }))
  }
  const number = (label: string, key: 'commissionPercent' | 'answerHours' | 'payDays' | 'maxSuppliersPerRfq', note: string, step = 1) => (
    <Field label={label} note={note}>
      <input className={box} type="number" min={0} step={step} value={form[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} />
    </Field>
  )
  const toggle = (label: string, key: 'onlineEnabled' | 'bankTransferEnabled' | 'buyersNeedApproval' | 'productsNeedApproval') => (
    <div className="flex items-center justify-between gap-4 text-sm font-medium text-slate-700">{label}<Switch on={form[key]} label={label} onChange={(on) => change({ [key]: on })} /></div>
  )
  const move = (index: number, by: 1 | -1) => {
    const sections = [...form.sections]
    const [one] = sections.splice(index, 1)
    if (one) sections.splice(index + by, 0, one)
    change({ sections })
  }
  const edit = (index: number, patch: Partial<B2bSettings['sections'][number]>) => change({ sections: form.sections.map((s, i) => (i === index ? { ...s, ...patch } : s)) })
  const word = (label: string, key: 'title' | 'subtitle' | 'searchHint' | 'bannerButton' | 'rfqText' | 'rfqButton', max: number, note?: string) => (
    <Field label={label} note={note}>
      <input className={box} maxLength={max} value={form.texts[key]} onChange={(e) => change({ texts: { ...form.texts, [key]: e.target.value } })} />
    </Field>
  )
  const trust = (label: string, at: 0 | 1 | 2) => (
    <Field label={label}>
      <input
        className={box}
        maxLength={24}
        value={form.texts.trust[at]}
        onChange={(e) => {
          const next: B2bSettings['texts']['trust'] = [...form.texts.trust]
          next[at] = e.target.value
          change({ texts: { ...form.texts, trust: next } })
        }}
      />
    </Field>
  )
  const store = () =>
    void run(async () => {
      setForm(await api('/settings', b2bSettingsSchema, { method: 'PUT', body: form }))
      setSaved(true)
    })
  return (
    <div className="space-y-6">
      <Panel title="Home page of the app" note="The parts of the first page, from top to bottom.">
        <div className="space-y-3">
          {form.sections.map((section, i) => (
            <div key={section.key} className="flex items-center gap-3">
              <IconButton icon={ArrowUp} tone="grey" label={`Move ${section.title} up`} disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton icon={ArrowDown} tone="grey" label={`Move ${section.title} down`} disabled={i === form.sections.length - 1} onClick={() => move(i, 1)} />
              <input aria-label={`Title of ${section.key}`} className={box} maxLength={60} value={section.title} onChange={(e) => edit(i, { title: e.target.value })} />
              <Switch on={section.isShown} label={`${section.title} is shown`} onChange={(isShown) => edit(i, { isShown })} />
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Words on the home page" note="Leave one empty to hide it. The title and the quotation button need a text.">
        <div className="grid gap-4 sm:grid-cols-2">
          {word('Title', 'title', 40)}
          {word('Line under the title', 'subtitle', 80)}
          {word('Hint in the search box', 'searchHint', 60)}
          {word('Button on banners', 'bannerButton', 20, 'Shown on banners that open a category.')}
          {word('Text about quotations', 'rfqText', 200)}
          {word('Quotation button', 'rfqButton', 30)}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {trust('Label with the shield', 0)}
          {trust('Label with the receipt', 1)}
          {trust('Label with the coupon', 2)}
        </div>
      </Panel>
      <Panel title="Approval">
        <div className="space-y-4">
          {toggle('An admin approves new buyers', 'buyersNeedApproval')}
          {toggle('An admin approves new and changed products', 'productsNeedApproval')}
        </div>
      </Panel>
      <Panel title="Payment">
        <div className="space-y-4">
          {toggle('Online payment', 'onlineEnabled')}
          {toggle('Bank transfer', 'bankTransferEnabled')}
          <Field label="Our bank account" note="Buyers see it on an order that waits for payment. Name, account number, IFSC and bank.">
            <textarea className={box} rows={4} maxLength={500} value={form.bankDetails} onChange={(e) => change({ bankDetails: e.target.value })} />
          </Field>
        </div>
      </Panel>
      <Panel title="Rules">
        <div className="grid gap-4 sm:grid-cols-2">
          {number('Commission in percent', 'commissionPercent', 'Of the goods, without GST and freight. For new orders.', 0.1)}
          <Field label="Smallest withdrawal in rupees">
            <input className={box} type="number" min={0} value={form.minWithdrawalPaise / 100} onChange={(e) => change({ minWithdrawalPaise: Math.round(Number(e.target.value) * 100) })} />
          </Field>
          {number('Hours to answer an order', 'answerHours', 'After this an order that the supplier did not answer is cancelled.')}
          {number('Days to pay', 'payDays', 'After this an accepted order that is not paid is cancelled.')}
          {number('Suppliers in one request', 'maxSuppliersPerRfq', 'How many suppliers a buyer can ask at once.')}
        </div>
      </Panel>
      <ActionError error={error} />
      <div className="flex items-center gap-4">
        <button type="button" disabled={busy} className={button} onClick={store}>Save settings</button>
        {isSaved && <p role="status" className="text-sm text-emerald-700">Saved. The app shows it the next time it loads.</p>}
      </div>
    </div>
  )
}
