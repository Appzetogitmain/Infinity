import { useState } from 'react'
import { deliveryLimitsSchema, type DeliveryLimits } from '@shared/contracts/grocery/delivery'
import { box, button, Field, Panel } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, inForm, Note, toPaise, useAction } from './parts'

const fetchLimits = () => api('/delivery-limits', deliveryLimitsSchema)

/** What a delivery boy earns for a Grocery order. Each module sets its own. */
export function DeliveryCommissionPage() {
  const state = useLoad(fetchLimits)
  return (
    <LoadState {...state}>
      {(limits) => (
        <div className="grid gap-6 lg:grid-cols-2">
          <Limit
            title="Commission for each order"
            note="The commission a delivery boy earns for one Grocery order. A change applies to new orders only."
            value={limits.riderPayPaise}
            onSave={async (riderPayPaise) => state.setData(await save({ riderPayPaise }))}
          />
        </div>
      )}
    </LoadState>
  )
}

export function DeliveryCashLimitPage() {
  const state = useLoad(fetchLimits)
  return (
    <LoadState {...state}>
      {(limits) => (
        <div className="space-y-6">
          <Note>
            Stores deliver their own Grocery orders and take the cash themselves. These two numbers are saved, but nothing uses them until an
            order can be given to a delivery partner.
          </Note>
          <Limits limits={limits} onSaved={state.setData} />
        </div>
      )}
    </LoadState>
  )
}

function Limits({ limits, onSaved }: { limits: DeliveryLimits; onSaved: (limits: DeliveryLimits) => void }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Limit
        title="Available Cash Limit"
        note="The most customers' cash one delivery partner may hold. 0 is no limit."
        value={limits.cashLimitPaise}
        onSave={async (cashLimitPaise) => onSaved(await save({ cashLimitPaise }))}
      />
      <Limit
        title="Minimum Withdrawal Amount"
        note="The smallest payout a delivery partner can ask for."
        value={limits.minWithdrawalPaise}
        onSave={async (minWithdrawalPaise) => onSaved(await save({ minWithdrawalPaise }))}
      />
    </div>
  )
}

/** All the numbers are saved together. The others are read again first, so a change made elsewhere is kept. */
const save = async (change: Partial<DeliveryLimits>) =>
  api('/delivery-limits', deliveryLimitsSchema, { method: 'PUT', body: { ...(await fetchLimits()), ...change } })

function Limit({ title, note, value, onSave }: { title: string; note: string; value: number; onSave: (paise: number) => Promise<void> }) {
  const [text, setText] = useState(inForm(value))
  const [isSaved, setSaved] = useState(false)
  const { run, busy, error } = useAction()
  return (
    <Panel title={title} note={note}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void run(() => onSave(toPaise(text))).then(setSaved)
        }}
      >
        <Field label="Amount (₹)">
          <input
            type="number"
            min={0}
            step={0.01}
            required
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setSaved(false)
            }}
            className={box}
          />
        </Field>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={busy} className={button}>
            Save
          </button>
          {isSaved && <span className="text-sm text-emerald-700">Saved</span>}
        </div>
        <ActionError error={error} />
      </form>
    </Panel>
  )
}
