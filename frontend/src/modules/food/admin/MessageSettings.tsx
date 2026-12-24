import { useState } from 'react'
import { Lock, RotateCcw } from 'lucide-react'
import { z } from 'zod'
import { channelSchema, orderMessageSchema, type ChannelDto, type OrderMessageDto } from '@shared/contracts/food/notifications'
import { ActionError, button, Cell, control, Panel, PillTabs, plainButton, Switch, TableCard, tones, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './parts'

const note = `rounded-xl border px-4 py-3 text-sm ${tones.blue}`

/** Reset and Save under a list of settings, with how many lines were changed. */
function SaveBar({ changed, busy, onReset, onSave }: { changed: number; busy: boolean; onReset: () => void; onSave: () => void }) {
  return (
    <div className="flex justify-end gap-3">
      <button type="button" disabled={busy || !changed} onClick={onReset} className={plainButton}>
        Reset
      </button>
      <button type="button" disabled={busy || !changed} onClick={onSave} className={button}>
        Save{changed ? ` (${changed})` : ''}
      </button>
    </div>
  )
}

/* ---------- Push Messages: the words for each step of an order ---------- */

const messagesSchema = z.array(orderMessageSchema)
const fetchMessages = () => api('/order-messages', messagesSchema)

export function PushMessagesPage() {
  const state = useLoad(fetchMessages)
  return <LoadState {...state}>{(saved) => <MessagesForm saved={saved} onSaved={state.setData} />}</LoadState>
}

function MessagesForm({ saved, onSaved }: { saved: OrderMessageDto[]; onSaved: (saved: OrderMessageDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [draft, setDraft] = useState(saved)
  const changed = draft.filter((one, index) => {
    const before = saved[index]
    return one.isEnabled !== before?.isEnabled || one.title !== before.title || one.message !== before.message
  }).length
  const set = (state: OrderMessageDto['state'], part: Partial<OrderMessageDto>) =>
    setDraft((now) => now.map((one) => (one.state === state ? { ...one, ...part } : one)))
  const save = () =>
    void run(async () => {
      const body = Object.fromEntries(draft.map(({ state, isEnabled, title, message }) => [state, { isEnabled, title, message }]))
      const result = await api('/order-messages', messagesSchema, { method: 'PUT', body })
      onSaved(result)
      setDraft(result)
    })

  return (
    <div className="space-y-6">
      <p role="note" className={note}>
        What the customer reads in the app’s inbox when their order changes. Leave a line empty to keep the built-in words. You can use{' '}
        <code>{'{orderId}'}</code> and <code>{'{reason}'}</code>. A change also applies to messages of earlier orders. Nothing is pushed to
        phones yet: that needs push keys.
      </p>
      <Panel title="Order messages">
        <div className="space-y-5">
          {draft.map((one) => (
            <div key={one.state} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">{one.label}</p>
                <div className="flex items-center gap-3">
                  {(one.title || one.message) && (
                    <button type="button" onClick={() => set(one.state, { title: '', message: '' })} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
                      <RotateCcw className="size-3" /> Use built-in words
                    </button>
                  )}
                  <Switch on={one.isEnabled} label={`${one.label} is on`} onChange={(isEnabled) => set(one.state, { isEnabled })} />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <input aria-label={`${one.label}: title`} disabled={!one.isEnabled} maxLength={80} placeholder={`${one.defaultTitle} (#{orderId})`} value={one.title} onChange={(e) => set(one.state, { title: e.target.value })} className={control} />
                <input aria-label={`${one.label}: message`} disabled={!one.isEnabled} maxLength={240} placeholder={one.defaultMessage} value={one.message} onChange={(e) => set(one.state, { message: e.target.value })} className={`${control} md:col-span-2`} />
              </div>
            </div>
          ))}
          <ActionError error={error} />
          <SaveBar changed={changed} busy={busy} onReset={() => setDraft(saved)} onSave={save} />
        </div>
      </Panel>
    </div>
  )
}

/* ---------- Notification Templates: what the system tells people ---------- */

const channelsSchema = z.array(channelSchema)
const fetchChannels = () => api('/notification-channels', channelsSchema)
const tabs = [
  { value: 'customer', label: 'Customer' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'driver', label: 'Delivery partner' },
] as const

export function NotificationChannelsPage() {
  const state = useLoad(fetchChannels)
  return <LoadState {...state}>{(saved) => <ChannelsForm saved={saved} onSaved={state.setData} />}</LoadState>
}

function ChannelsForm({ saved, onSaved }: { saved: ChannelDto[]; onSaved: (saved: ChannelDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [draft, setDraft] = useState(saved)
  const [tab, setTab] = useState<ChannelDto['audience']>('customer')
  const changed = draft.filter((one, index) => one.isOn !== saved[index]?.isOn).length
  const save = () =>
    void run(async () => {
      const body = Object.fromEntries(draft.map((one) => [one.key, one.isOn]))
      const result = await api('/notification-channels', channelsSchema, { method: 'PUT', body })
      onSaved(result)
      setDraft(result)
    })
  const notSent = <span className="text-xs text-slate-400">Not sent</span>

  return (
    <div className="space-y-6">
      <p role="note" className={note}>
        What the system tells people by itself, in the inbox of the apps. Switching one off takes it out of the inbox. No push, SMS or
        e-mail is sent for these events.
      </p>
      <PillTabs value={tab} onChange={setTab} tabs={[...tabs]} />
      <TableCard columns={['Topic', 'In the app', 'Push notification', 'SMS', 'Mail']}>
        {draft
          .filter((one) => one.audience === tab)
          .map((one) => (
            <tr key={one.key} className="hover:bg-slate-50/80">
              <Cell>
                <p className="font-medium text-slate-900">{one.topic}</p>
                <p className="text-xs text-slate-500">{one.description}</p>
              </Cell>
              <Cell>
                <div className="flex items-center gap-2">
                  <Switch
                    on={one.isOn}
                    label={`${one.topic} is on`}
                    disabled={one.isLocked}
                    onChange={(isOn) => setDraft((now) => now.map((other) => (other.key === one.key ? { ...other, isOn } : other)))}
                  />
                  {one.isLocked && (
                    <span className="flex items-center gap-1 text-[11px] text-slate-500">
                      <Lock className="size-3" /> Always on
                    </span>
                  )}
                </div>
              </Cell>
              <Cell>{notSent}</Cell>
              <Cell>{notSent}</Cell>
              <Cell>{notSent}</Cell>
            </tr>
          ))}
      </TableCard>
      <ActionError error={error} />
      <SaveBar changed={changed} busy={busy} onReset={() => setDraft(saved)} onSave={save} />
    </div>
  )
}
