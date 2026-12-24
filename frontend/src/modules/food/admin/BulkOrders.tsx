import { useState } from 'react'
import { bulkOverviewSchema, vehicleTypes, type BulkOverview, type BulkRules } from '@shared/contracts/food/order-desk'
import { box, button, Field, Panel, plainButton, Switch, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { OrderDesk } from './OrderDesk'
import { ActionError, api, dateTime, inForm, Note, rupees, toPaise, useAction, words } from './parts'

const fetchBulk = () => api('/bulk-orders', bulkOverviewSchema)

function describe(rules: BulkRules) {
  if (!rules.isEnabled) return 'Bulk orders are off: every order is an ordinary order.'
  const triggers = [
    rules.minAmountPaise !== null && `the food comes to ${rupees(rules.minAmountPaise)} or more`,
    rules.minQuantity !== null && `there are ${rules.minQuantity} or more of one dish`,
  ].filter(Boolean)
  return [
    `Bulk when ${triggers.join(' or ')}`,
    rules.requiresApproval ? `restaurant approves within ${rules.approvalMinutes} min` : 'answered like any order',
    rules.vehicleTypes.length ? `vehicles: ${rules.vehicleTypes.map(words).join(', ')}` : 'any rider',
  ].join(' · ')
}

const stats: [key: keyof BulkOverview['activity'], label: string][] = [
  ['total', 'Bulk orders'],
  ['waiting', 'Waiting for the restaurant now'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['timedOut', 'Timed out'],
  ['noRider', 'No rider found now'],
]

function RulesWindow({ rules, onClose, onSaved }: { rules: BulkRules; onClose: () => void; onSaved: (next: BulkOverview) => void }) {
  const { run, busy, error } = useAction()
  const [isEnabled, setIsEnabled] = useState(rules.isEnabled)
  const [amount, setAmount] = useState(rules.minAmountPaise === null ? '' : inForm(rules.minAmountPaise))
  const [quantity, setQuantity] = useState(rules.minQuantity === null ? '' : String(rules.minQuantity))
  const [requiresApproval, setRequiresApproval] = useState(rules.requiresApproval)
  const [minutes, setMinutes] = useState(String(rules.approvalMinutes))
  const [vehicles, setVehicles] = useState(rules.vehicleTypes)
  const hasNoTrigger = isEnabled && !amount && !quantity

  const save = () =>
    run(async () => {
      const next = await api('/bulk-orders', bulkOverviewSchema, {
        method: 'PUT',
        body: {
          isEnabled,
          minAmountPaise: amount ? toPaise(amount) : null,
          minQuantity: quantity ? Number(quantity) : null,
          requiresApproval,
          approvalMinutes: Number(minutes),
          vehicleTypes: vehicles,
        },
      })
      onSaved(next)
      onClose()
    })

  return (
    <Window
      title="Bulk order rules"
      note="For new orders only. Orders already placed keep the rules they were placed under."
      onClose={onClose}
      onSubmit={() => void save()}
      submit="Save for new orders"
      isBlocked={busy || hasNoTrigger || !minutes}
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-medium text-slate-900">Bulk orders</p>
          <p className="text-xs text-slate-500">Off: every order is an ordinary order.</p>
        </div>
        <Switch on={isEnabled} label="Bulk orders" onChange={setIsEnabled} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Order is bulk from (₹)" note="The food in the cart, before any discount. Empty: the amount does not count.">
          <input type="number" min={1} step="0.01" placeholder="e.g. 3000" disabled={!isEnabled} value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
        </Field>
        <Field label="Or when one dish reaches" note="Same dish and size. 20 different dishes of one each is not bulk.">
          <input type="number" min={2} max={999} placeholder="e.g. 20" disabled={!isEnabled} value={quantity} onChange={(e) => setQuantity(e.target.value)} className={box} />
        </Field>
      </div>
      {hasNoTrigger && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">Set an amount or a quantity, or no order will ever count as bulk.</p>
      )}
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-medium text-slate-900">Restaurant must approve a bulk order</p>
          <p className="text-xs text-slate-500">Off: the restaurant answers it like any order, on the usual wait.</p>
        </div>
        <Switch on={requiresApproval} label="Restaurant must approve a bulk order" disabled={!isEnabled} onChange={setRequiresApproval} />
      </div>
      <Field label="Time to approve (minutes)" note="After this the order is cancelled.">
        <input
          type="number"
          min={1}
          max={1440}
          disabled={!isEnabled || !requiresApproval}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className={box}
        />
      </Field>
      <fieldset disabled={!isEnabled} className="space-y-2">
        <legend className="font-medium text-slate-900">Vehicles that may carry a bulk order</legend>
        <p className="text-xs text-slate-500">None ticked: any rider. Otherwise only riders on these vehicles are offered it.</p>
        <div className="flex flex-wrap gap-2">
          {vehicleTypes.map((type) => (
            <label key={type} className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2">
              <input
                type="checkbox"
                checked={vehicles.includes(type)}
                onChange={(e) => setVehicles((now) => (e.target.checked ? [...now, type] : now.filter((one) => one !== type)))}
              />
              {words(type)}
            </label>
          ))}
        </div>
      </fieldset>
      <ActionError error={error} />
    </Window>
  )
}

function BulkRulesPanel() {
  const state = useLoad(fetchBulk)
  const [isEditing, setIsEditing] = useState(false)
  return (
    <LoadState {...state}>
      {({ rules, updatedAt, updatedByName, activity }) => (
        <Panel
          title="Bulk order rules"
          note={describe(rules)}
          action={
            <button type="button" onClick={() => setIsEditing(true)} className={updatedAt ? plainButton : button}>
              {updatedAt ? 'Change' : 'Set up'}
            </button>
          }
        >
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {stats.map(([key, label]) => {
              const isBad = key === 'noRider' && activity[key] > 0
              return (
                <div key={key} className={`rounded-xl px-4 py-3 ${isBad ? 'bg-rose-50' : 'bg-slate-50'}`}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className={`text-lg font-semibold ${isBad ? 'text-rose-700' : 'text-slate-900'}`}>{activity[key].toLocaleString('en-IN')}</dd>
                </div>
              )
            })}
          </dl>
          <div className="mt-3">
            <Note>
              Counted over the last 7 days, except the two that say &quot;now&quot;.
              {updatedAt && ` Rules last changed ${dateTime(updatedAt)}${updatedByName && ` by ${updatedByName}`}.`}
            </Note>
          </div>
          {isEditing && <RulesWindow rules={rules} onClose={() => setIsEditing(false)} onSaved={state.setData} />}
        </Panel>
      )}
    </LoadState>
  )
}

export const BulkOrdersPage = () => (
  <div className="space-y-6">
    <BulkRulesPanel />
    <OrderDesk group="bulk" />
  </div>
)
export const BulkWaitingPage = () => <OrderDesk group="bulk_waiting" note="Bulk orders the restaurant has not approved yet. They are cancelled when its time runs out." />
export const BulkNoRiderPage = () => (
  <OrderDesk group="bulk_no_rider" note="Bulk orders the restaurant accepted and no rider has taken yet. Bring a rider with an allowed vehicle online, or allow more vehicles." />
)
