import { useState } from 'react'
import { deliveryLimitsSchema, type DeliveryLimits } from '@shared/contracts/grocery/delivery'
import { box, button, Field, Panel, TableCard } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, inForm, Note, toPaise, useAction } from './parts'

const fetchLimits = () => api('/delivery-limits', deliveryLimitsSchema)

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

/** Both numbers are saved together. The other one is read again first, so a change made elsewhere is kept. */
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

/* ---------- Lists that stay empty until an order can have a delivery partner ---------- */

/** Nothing is asked from the server, because nothing can be in these lists. */
const noPartnerYet = (columns: string[], empty: string, emptyNote: string) => () => (
  <TableCard columns={columns} isEmpty empty={empty} emptyNote={emptyNote}>
    {null}
  </TableCard>
)

export const CashSettlementsPage = noPartnerYet(
  ['#', 'Date', 'Partner', 'ID', 'Amount', 'Status'],
  'No cash settlements',
  'Stores deliver their own Grocery orders and keep the cash, so no delivery partner holds any that could be handed in.'
)
export const PartnerReviewsPage = noPartnerYet(
  ['SI', 'Order ID', 'Partner', 'Customer', 'Review', 'Rating', 'Date & Time'],
  'No partner reviews',
  'Stores deliver their own Grocery orders. Customers rate the store, and those ratings are under Seller Reviews.'
)
export const PartnerEarningsPage = noPartnerYet(
  ['SI', 'Partner', 'Phone', 'Order ID', 'Seller', 'Earning', 'Order Total', 'Status', 'Date'],
  'No partner earnings',
  'Stores deliver their own Grocery orders, so no delivery partner has earned anything in Grocery.'
)
export const DeliveryWithdrawalsPage = noPartnerYet(
  ['#', 'Amount', 'Delivery Partner', 'ID', 'Request Time', 'Status', 'Action'],
  'No withdrawal requests',
  'No delivery partner earns from Grocery orders yet, so there is nothing to withdraw.'
)
