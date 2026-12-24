import { useState, type FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { cashbackOfferSchema, type CashbackOfferDto } from '@shared/contracts/food/marketing'
import {
  ActionError, box, button, Cell, control, Field, IconButton, Panel, Pill, plainButton, SearchBox, Switch, TableCard, Toolbar, tones,
  useAction, usePager,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, inForm, rupees, toBps, toPaise } from './parts'
import { fromBox, stageOf, toBox } from './schedule'

const listSchema = z.array(cashbackOfferSchema)
const fetchOffers = () => api('/cashback', listSchema)

const start = (offer?: CashbackOfferDto) => ({
  title: offer?.title ?? '',
  type: offer?.cashbackType ?? 'percent',
  value: offer ? inForm(offer.cashbackType === 'percent' ? offer.percentBps : offer.flatPaise) : '',
  minOrder: offer?.minOrderPaise ? inForm(offer.minOrderPaise) : '',
  maxCashback: offer?.maxCashbackPaise ? inForm(offer.maxCashbackPaise) : '',
  perUserLimit: String(offer?.perUserLimit ?? ''),
  isFirstOrderOnly: offer?.isFirstOrderOnly ?? false,
  startsAt: offer?.startsAt ?? null,
  endsAt: offer?.endsAt ?? null,
})

export function CashbackPage() {
  const state = useLoad(fetchOffers)
  const saving = useAction()
  const changing = useAction()
  const [form, setForm] = useState(() => start())
  /** The offer being changed. Without one, the form adds a new one. */
  const [editing, setEditing] = useState<CashbackOfferDto>()
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const set = (part: Partial<typeof form>) => setForm((now) => ({ ...now, ...part }))
  const isPercent = form.type === 'percent'
  const open = (offer?: CashbackOfferDto) => {
    setEditing(offer)
    setForm(start(offer))
    if (offer) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const send = async (body: object, id?: string) => {
    await api(`/cashback${id ? `/${id}` : ''}`, cashbackOfferSchema, { method: id ? 'PUT' : 'POST', body })
    await state.reload()
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    const body = {
      title: form.title,
      cashbackType: form.type,
      percentBps: isPercent ? toBps(form.value) : 0,
      flatPaise: isPercent ? 0 : toPaise(form.value),
      maxCashbackPaise: isPercent ? toPaise(form.maxCashback) : 0,
      minOrderPaise: toPaise(form.minOrder),
      perUserLimit: form.perUserLimit ? Number(form.perUserLimit) : null,
      isFirstOrderOnly: form.isFirstOrderOnly,
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      isActive: editing?.isActive ?? true,
    }
    if (await saving.run(() => send(body, editing?.id))) open()
  }
  const remove = ({ id, title }: CashbackOfferDto) => {
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return
    void changing.run(async () => {
      await api(`/cashback/${id}`, z.null(), { method: 'DELETE' })
      if (editing?.id === id) open()
      await state.reload()
    })
  }

  return (
    <LoadState {...state}>
      {(offers) => {
        const shown = offers.filter(
          (offer) => (type === 'all' || offer.cashbackType === type) && offer.title.toLowerCase().includes(query.trim().toLowerCase())
        )
        return (
          <div className="space-y-6">
            <p role="note" className={`rounded-xl border px-4 py-3 text-sm ${tones.amber}`}>
              No cashback is paid yet, and customers do not see these offers. They are saved for when the customer wallet is ready.
            </p>
            <Panel title={editing ? 'Edit Cashback Offer' : 'Create Cashback Offer'}>
              <form onSubmit={(e) => void submit(e)} className="space-y-6">
                <div className="grid gap-6 md:grid-cols-3">
                  <Field label="Title *">
                    <input required maxLength={120} placeholder="Weekend cashback" value={form.title} onChange={(e) => set({ title: e.target.value })} className={box} />
                  </Field>
                  <Field label="Cashback type">
                    <select value={form.type} onChange={(e) => set({ type: e.target.value as typeof form.type, value: '', maxCashback: '' })} className={box}>
                      <option value="percent">Percentage (%) of the item total</option>
                      <option value="flat">Flat amount (₹)</option>
                    </select>
                  </Field>
                  <Field label={isPercent ? 'Cashback (%) *' : 'Cashback (₹) *'}>
                    <input type="number" required min={0.01} max={isPercent ? 100 : 100000} step={0.01} value={form.value} onChange={(e) => set({ value: e.target.value })} className={box} />
                  </Field>
                  <Field label="Minimum order (₹)">
                    <input type="number" min={0} max={100000} step={0.01} placeholder="0" value={form.minOrder} onChange={(e) => set({ minOrder: e.target.value })} className={box} />
                  </Field>
                  <Field label="Maximum cashback (₹)">
                    <input type="number" min={0} max={100000} step={0.01} placeholder="0 = no cap" disabled={!isPercent} value={form.maxCashback} onChange={(e) => set({ maxCashback: e.target.value })} className={box} />
                  </Field>
                  <Field label="Times per customer">
                    <input type="number" min={1} max={100000} step={1} placeholder="No limit" value={form.perUserLimit} onChange={(e) => set({ perUserLimit: e.target.value })} className={box} />
                  </Field>
                  <Field label="Start date">
                    <input type="datetime-local" value={toBox(form.startsAt)} onChange={(e) => set({ startsAt: fromBox(e.target.value) })} className={box} />
                  </Field>
                  <Field label="End date">
                    <input type="datetime-local" min={toBox(form.startsAt) || undefined} value={toBox(form.endsAt)} onChange={(e) => set({ endsAt: fromBox(e.target.value) })} className={box} />
                  </Field>
                  <label className="flex items-center gap-3 self-center text-sm text-slate-700">
                    <input type="checkbox" checked={form.isFirstOrderOnly} onChange={(e) => set({ isFirstOrderOnly: e.target.checked })} className="size-4" />
                    Only the customer’s first delivered order
                  </label>
                </div>
                <ActionError error={saving.error} />
                <div className="flex justify-end gap-3">
                  <button type="button" disabled={saving.busy} onClick={() => open()} className={plainButton}>
                    {editing ? 'Cancel' : 'Reset'}
                  </button>
                  <button type="submit" disabled={saving.busy} className={button}>
                    {editing ? 'Update' : 'Submit'}
                  </button>
                </div>
              </form>
            </Panel>

            <Toolbar
              note={
                <span className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  Cashback Offers <Pill>{shown.length}</Pill>
                </span>
              }
            >
              <select aria-label="Cashback type" value={type} onChange={(e) => setType(e.target.value)} className={control}>
                <option value="all">All types</option>
                <option value="percent">Percentage</option>
                <option value="flat">Flat amount</option>
              </select>
              <SearchBox label="Search by title" value={query} onChange={setQuery} />
            </Toolbar>
            <ActionError error={changing.error} />
            <OfferTable
              offers={shown}
              busy={changing.busy}
              onActive={(offer, isActive) => void changing.run(() => send({ ...offer, isActive }, offer.id))}
              onEdit={open}
              onRemove={remove}
            />
          </div>
        )
      }}
    </LoadState>
  )
}

function OfferTable({
  offers,
  busy,
  onActive,
  onEdit,
  onRemove,
}: {
  offers: CashbackOfferDto[]
  busy: boolean
  onActive: (offer: CashbackOfferDto, isActive: boolean) => void
  onEdit: (offer: CashbackOfferDto) => void
  onRemove: (offer: CashbackOfferDto) => void
}) {
  const { shown, start: first, pager } = usePager(offers)
  const amount = (offer: CashbackOfferDto) =>
    offer.cashbackType === 'flat'
      ? rupees(offer.flatPaise)
      : `${offer.percentBps / 100}%${offer.maxCashbackPaise ? ` (max ${rupees(offer.maxCashbackPaise)})` : ''}`
  return (
    <TableCard
      columns={['SI', 'Title', 'Cashback', 'Min Order', 'Per Customer', 'Duration', 'Status', 'Action']}
      isEmpty={!offers.length}
      empty="No cashback offers yet"
      footer={pager}
    >
      {shown.map((offer, index) => {
        const stage = stageOf(offer)
        return (
          <tr key={offer.id} className="hover:bg-slate-50/80">
            <Cell>{first + index + 1}</Cell>
            <Cell className="font-medium">
              {offer.title} {offer.isFirstOrderOnly && <Pill tone="blue">First order</Pill>}
            </Cell>
            <Cell>{amount(offer)}</Cell>
            <Cell>{rupees(offer.minOrderPaise)}</Cell>
            <Cell>{offer.perUserLimit ? `${offer.perUserLimit} time(s)` : 'No limit'}</Cell>
            <Cell>
              {offer.startsAt ? dateTime(offer.startsAt) : 'Now'} – {offer.endsAt ? dateTime(offer.endsAt) : 'no end'}
            </Cell>
            <Cell>
              <div className="flex items-center gap-2">
                <Switch on={offer.isActive} label={`${offer.title} is on`} disabled={busy} onChange={(isOn) => onActive(offer, isOn)} />
                {(stage.label === 'Expired' || stage.label === 'Scheduled') && <Pill tone={stage.tone}>{stage.label}</Pill>}
              </div>
            </Cell>
            <Cell className="whitespace-nowrap">
              <IconButton icon={Pencil} label={`Edit ${offer.title}`} onClick={() => onEdit(offer)} />
              <IconButton icon={Trash2} tone="red" label={`Delete ${offer.title}`} disabled={busy} onClick={() => onRemove(offer)} />
            </Cell>
          </tr>
        )
      })}
    </TableCard>
  )
}
