import { useCallback, useState } from 'react'
import { z } from 'zod'
import { endShopOrderSchema, returnReasonNames, shopOrderSchema, shopOrderStates, type ShopOrderDto, type ShopOrderState } from '@shared/contracts/pet-care/shop'
import { ActionError, box, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Facts, has, moneyCell, right, StateFilter } from './Orders'
import { api, dateTime, day, rupees, Two } from './parts'
import { SafetyReports } from './ShopOrdersSafety'
import { ViewNote } from './ShopOrdersNote'

const words: Record<ShopOrderState, [string, Tone]> = {
  awaiting_payment: ['Waiting for the payment', 'amber'], placed: ['Waiting for the seller', 'amber'], packed: ['Packed', 'blue'], shipped: ['On the way', 'blue'], delivered: ['Delivered', 'green'],
  return_requested: ['Return asked for', 'amber'], returned: ['Returned', 'grey'], completed: ['Finished', 'green'], rejected: ['Rejected', 'red'], cancelled: ['Cancelled', 'grey'],
}
const returnWords = { requested: 'waiting for the seller', approved: 'approved, waiting for the item', received: 'item is back', rejected: 'refused', timed_out: 'ended, the seller did not say in time that it is back' }

type Tab = 'orders' | 'safety'
export function ShopOrdersPage() {
  const [tab, setTab] = useState<Tab>('orders')
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'orders', label: 'Orders' }, { value: 'safety', label: 'Safety reports' }]} />
      {tab === 'orders' ? <Orders /> : <SafetyReports />}
    </div>
  )
}

const State = ({ order: o }: { order: ShopOrderDto }) => (
  <div className="flex flex-wrap gap-1">
    <Pill tone={words[o.status][1]}>{words[o.status][0]}</Pill>
    {o.lines.some(({ isStopped }) => isStopped) && <Pill tone="red">Stopped batch</Pill>}
  </div>
)

function Orders() {
  const [status, setStatus] = useState<ShopOrderState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/shop/orders${status ? `?status=${status}` : ''}`, z.array(shopOrderSchema)), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((o) => has(search, o.seller.name, o.seller.phone, o.customer.name, o.customer.phone, o.pet.name, o.trackingNumber, o.id, ...o.lines.map(({ name }) => name)))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 300 newest orders of food and accessories. One that is not paid or not packed in time ends by itself.">
            <StateFilter value={status} onChange={setStatus} states={shopOrderStates.map((one) => [one, words[one][0]])} />
            <SearchBox label="Search by product, seller, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Order', 'Customer', 'Seller', 'Bill', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'Nothing was ordered yet'} footer={pager}>
            {shown.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50/80">
                <Cell><Two top={`${o.lines[0]?.name ?? ''}${o.lines.length > 1 ? ` and ${o.lines.length - 1} more` : ''}`} bottom={dateTime(o.createdAt)} /></Cell>
                <Cell><Two top={o.customer.name || 'Customer'} bottom={o.customer.phone} /></Cell>
                <Cell><Two top={o.seller.name} bottom={o.seller.phone} /></Cell>
                <Cell>{moneyCell(o)}</Cell>
                <Cell><State order={o} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(o.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <OrderWindow order={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const batchWords = ({ code, expiresOn, quantity }: ShopOrderDto['lines'][number]['batches'][number]) => `${quantity} of batch ${code}${expiresOn ? `, until ${day(expiresOn)}` : ''}`

function OrderWindow({ order: o, onClose, onChanged }: { order: ShopOrderDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const back = o.return
  const returned = o.lines.find(({ id }) => id === back?.lineId)
  return (
    <Window wide title={`Order for ${o.pet.name}`} note={`Ordered ${dateTime(o.createdAt)}, number ${o.id}`} onClose={onClose}>
      <State order={o} />
      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
        {o.lines.map((line) => (
          <li key={line.id} className="flex items-start gap-3 px-4 py-3">
            <Thumb src={line.image} name={line.name} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{line.name}</p>
              <p className="text-xs text-slate-500">{line.variant}</p>
              <p className="text-xs text-slate-500">{line.batches.map(batchWords).join('; ')}</p>
              {line.isStopped && <Pill tone="red">Stopped batch</Pill>}
            </div>
            <p className="whitespace-nowrap">{line.quantity} × {rupees(line.pricePaise)}</p>
          </li>
        ))}
      </ul>
      <Facts
        facts={[
          ['Customer', `${o.customer.name}, ${o.customer.phone}`], ['Seller', `${o.seller.name}, ${o.seller.phone}`],
          ['Address', [o.address.line, o.address.landmark, `${o.address.city} ${o.address.pincode}`].filter(Boolean).join(', ')],
          ['Pack before', o.packBy ? dateTime(o.packBy) : ''], ['Packed', o.packedAt ? dateTime(o.packedAt) : ''],
          ['Sent', o.shippedAt ? `${dateTime(o.shippedAt)}, ${o.carrier}${o.trackingNumber ? `, ${o.trackingNumber}` : ''}` : ''], ['Delivered', o.deliveredAt ? dateTime(o.deliveredAt) : ''],
          ['Can come back', o.returnUntil ? `Until ${day(o.returnUntil)}` : ''],
          ['Products', rupees(o.itemsPaise)], ['Delivery', rupees(o.deliveryPaise)], ['Total', rupees(o.totalPaise)],
          ['Paid', o.paidPaise ? `${rupees(o.paidPaise)} online` : 'Nothing yet'], ['Given back', o.refundPaise ? rupees(o.refundPaise) : ''], ['Reason', o.cancelReason],
          ['Rating', o.review ? `${o.review.rating} of 5${o.review.comment ? `: ${o.review.comment}` : ''}` : ''],
        ]}
      />
      {back && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <h3 className="text-base font-bold text-slate-900">{back.kind === 'exchange' ? 'Exchange' : 'Return'}</h3>
          <Facts
            facts={[
              ['Status', `${dateTime(back.createdAt)}, ${returnWords[back.status]}`], ['Product', `${back.quantity} × ${returned?.name ?? ''}, ${returned?.variant ?? ''}`], ['Why', returnReasonNames[back.reason]],
              ['Owner wrote', back.note], ['Wanted instead', back.wanted], ['Seller wrote', back.answer], ['Sent with', [back.carrier, back.trackingNumber].filter(Boolean).join(', ')],
              ['Money back', back.refundPaise ? rupees(back.refundPaise) : ''],
            ]}
          />
          {back.photos.length > 0 && <div className="flex flex-wrap gap-3">{back.photos.map((photo) => <Thumb key={photo} src={photo} name="Return" className="size-28" />)}</div>}
        </div>
      )}
      {o.vetNote && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <Two top={`Note of ${o.vetNote.vetName}`} bottom={`Valid until ${day(o.vetNote.validUntil)}. Each time it is opened is written down.`} />
          <ViewNote orderId={o.id} />
        </div>
      )}
      {o.canCancel && <CancelOrder order={o} onDone={onChanged} />}
    </Window>
  )
}

function CancelOrder({ order: o, onDone }: { order: ShopOrderDto; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [note, setNote] = useState('')
  const [isBack, setBack] = useState<boolean>()
  const isReturn = o.status === 'return_requested'
  const isSent = o.status === 'shipped'
  const about = isReturn ? 'The owner gets the money for the returned pieces, also for an exchange. The customer and the seller read the reason.'
    : isSent ? 'Only when it was lost or could not be delivered. Everything that was paid goes back.'
      : 'Everything that was paid goes back. The customer and the seller read the reason.'
  const cancel = () =>
    run(async () => {
      await api(`/shop/orders/${o.id}/cancel`, shopOrderSchema, { method: 'POST', body: endShopOrderSchema.parse({ note, ...(isSent ? { isBack } : {}) }) })
      await onDone()
    })
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label={isReturn ? 'End this return for the seller' : 'Cancel this'} note={about}>
        <input value={note} maxLength={300} placeholder="Reason" onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      {isSent && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Is the parcel back at the seller?</legend>
          {([[true, 'Yes. The products can be sold again, except food.'], [false, 'No, it is lost or still away. The stock stays as it is.']] as const).map(([value, label]) => (
            <label key={label} className="flex items-center gap-2"><input type="radio" name="isBack" className="size-4" checked={isBack === value} onChange={() => setBack(value)} />{label}</label>
          ))}
        </fieldset>
      )}
      <ActionError error={error} />
      <button type="button" disabled={busy || note.trim().length < 3 || (isSent && isBack === undefined)} className={plainButton} onClick={() => void cancel()}>{busy ? 'Saving…' : o.paidPaise ? 'End and give back' : 'Cancel the order'}</button>
    </div>
  )
}
