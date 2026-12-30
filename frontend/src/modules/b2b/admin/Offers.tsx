import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { b2bPromotionInputSchema, b2bPromotionSchema, type B2bPromotion, type B2bPromotionInput } from '@shared/contracts/b2b'
import { ActionError, AddButton, box, Cell, Field, IconButton, Pill, Switch, TableCard, Toolbar, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees } from './api'
import { Rupees } from './parts'

const fetchOffers = () => api('/offers', z.array(b2bPromotionSchema))
/** Infinity's offers for suppliers. Suppliers make their own offers for buyers in the Vendor app. */
export function OffersPage() {
  const state = useLoad(fetchOffers)
  return <LoadState {...state}>{(offers) => <Offers offers={offers} reload={state.reload} />}</LoadState>
}

const dayInIndia = (after = 0) => new Date(Date.now() + after * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10)
const newOffer = (): B2bPromotionInput => ({ title: '', percent: 10, minOrderPaise: 0, maxDiscountPaise: null, startsOn: dayInIndia(), endsOn: dayInIndia(30), isActive: true })
function phaseOf({ isActive, startsOn, endsOn }: B2bPromotion) {
  const today = dayInIndia()
  if (!isActive) return <Pill>Off</Pill>
  if (endsOn < today) return <Pill>Over</Pill>
  return startsOn > today ? <Pill tone="amber">Later</Pill> : <Pill tone="green">Running</Pill>
}

function Offers({ offers, reload }: { offers: B2bPromotion[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: B2bPromotionInput }>()
  const change = (patch: Partial<B2bPromotionInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: B2bPromotionInput, id?: string) =>
    run(async () => {
      const checked = b2bPromotionInputSchema.safeParse(form)
      if (!checked.success) throw new Error(checked.error.issues[0]?.message)
      await api(id ? `/offers/${id}` : '/offers', b2bPromotionSchema, { method: id ? 'PUT' : 'POST', body: checked.data })
      await reload()
      setOpen(undefined)
    })
  const remove = ({ id, title }: B2bPromotion) => {
    if (!window.confirm(`Remove the offer ${title}? This cannot be undone.`)) return
    void run(async () => {
      await api(`/offers/${id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note="Offers for suppliers who buy from Infinity. The best one counts by itself, without a code. Suppliers make their own offers for buyers.">
        <AddButton label="Add offer" onClick={() => setOpen({ form: newOffer() })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Offer', 'Discount', 'From', 'Days', 'Status', 'Active', { label: 'Actions', className: 'text-right' }]} isEmpty={!offers.length} empty="No offers yet">
        {offers.map((offer) => {
          const { id, ...form } = offer
          return (
            <tr key={id} className="hover:bg-slate-50/80">
              <Cell className="font-medium text-slate-900">{form.title}</Cell>
              <Cell>{form.percent}%{form.maxDiscountPaise !== null && <p className="text-xs text-slate-500">up to {rupees(form.maxDiscountPaise)}</p>}</Cell>
              <Cell>{form.minOrderPaise ? rupees(form.minOrderPaise) : 'Every purchase'}</Cell>
              <Cell>{form.startsOn} to {form.endsOn}</Cell>
              <Cell>{phaseOf(offer)}</Cell>
              <Cell><Switch on={form.isActive} label={`${form.title} is active`} disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} /></Cell>
              <Cell>
                <div className="flex justify-end gap-1">
                  <IconButton icon={Pencil} label={`Edit ${form.title}`} onClick={() => setOpen({ id, form })} />
                  <IconButton icon={Trash2} tone="red" label={`Remove ${form.title}`} disabled={busy} onClick={() => remove(offer)} />
                </div>
              </Cell>
            </tr>
          )
        })}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit offer' : 'Add offer'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <Field label="Title"><input className={box} required maxLength={60} value={open.form.title} onChange={(e) => change({ title: e.target.value })} /></Field>
          <Field label="Discount in percent" note="Of the goods, before GST."><input className={box} type="number" min={1} max={90} value={open.form.percent} onChange={(e) => change({ percent: Number(e.target.value) })} /></Field>
          <Rupees label="For purchases from" value={open.form.minOrderPaise} onChange={(minOrderPaise) => change({ minOrderPaise })} note="Value of the goods in rupees. 0 is every purchase." />
          <Rupees label="Largest discount" value={open.form.maxDiscountPaise ?? 0} onChange={(paise) => change({ maxDiscountPaise: paise || null })} note="In rupees. 0 is no limit." />
          <div className="grid grid-cols-2 gap-4">
            <Field label="First day"><input className={box} type="date" required value={open.form.startsOn} onChange={(e) => change({ startsOn: e.target.value })} /></Field>
            <Field label="Last day"><input className={box} type="date" required value={open.form.endsOn} onChange={(e) => change({ endsOn: e.target.value })} /></Field>
          </div>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
