import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { cashbackSchema, type CashbackDto } from '@shared/contracts/grocery/marketing'
import { box, button, Cell, control, IconButton, Panel, Pill, plainButton, SearchBox, Switch, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import {
  DayFields, DiscountFields, fromDaysForm, fromDiscountForm, LimitField, phaseOf, PhasePill, RupeeField, showDays, showDiscount, toDaysForm, toDiscountForm, useRows,
} from './MarketingParts'
import { ActionError, Field, inForm, Note, rupees, toPaise } from './parts'

export function CashbackPage() {
  const { state, busy, error, save, remove } = useRows('/cashback', cashbackSchema)
  const [edited, setEdited] = useState<CashbackDto>()
  /** A new number empties the form after an offer was added. */
  const [round, setRound] = useState(0)
  const reset = () => {
    setEdited(undefined)
    setRound(round + 1)
  }

  return (
    <div className="space-y-6">
      <Note>Offers are saved, but no cashback is paid yet: customers have no wallet it could go into.</Note>
      <CashbackForm
        key={edited?.id ?? round}
        offer={state.data?.find((row) => row.id === edited?.id)}
        busy={busy}
        onSave={(body) => void save(body, edited?.id).then((ok) => ok && reset())}
        onReset={reset}
      />
      <ActionError error={error} />
      <LoadState {...state}>
        {(offers) => (
          <CashbackTable
            offers={offers}
            busy={busy}
            onChange={(offer) => void save(offer, offer.id)}
            onEdit={(offer) => {
              setEdited(offer)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onRemove={(offer) => {
              void remove(offer.id, `Delete "${offer.title}"? This cannot be undone.`).then((ok) => ok && edited?.id === offer.id && reset())
            }}
          />
        )}
      </LoadState>
    </div>
  )
}

function CashbackTable({
  offers,
  busy,
  onChange,
  onEdit,
  onRemove,
}: {
  offers: CashbackDto[]
  busy: boolean
  onChange: (offer: CashbackDto) => void
  onEdit: (offer: CashbackDto) => void
  onRemove: (offer: CashbackDto) => void
}) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const found = offers.filter((o) => (!type || o.discountType === type) && o.title.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown, start, pager } = usePager(found)
  return (
    <>
      <Toolbar note={`${found.length} ${found.length === 1 ? 'offer' : 'offers'}`}>
        <select aria-label="Cashback type" value={type} onChange={(e) => setType(e.target.value)} className={control}>
          <option value="">All types</option>
          <option value="percent">Percentage</option>
          <option value="flat">Flat amount</option>
        </select>
        <SearchBox label="Search by title" value={query} onChange={setQuery} />
      </Toolbar>
      <TableCard
        columns={['SI', 'Title', 'Cashback', 'Min Order', 'Per Customer', 'Duration', 'Status', 'Action']}
        isEmpty={!found.length}
        empty="No cashback offers yet"
        footer={pager}
      >
        {shown.map((offer, index) => (
          <tr key={offer.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell className="font-semibold text-slate-900">
              {offer.title} {offer.isFirstOrderOnly && <Pill tone="violet">First order</Pill>}
            </Cell>
            <Cell>{showDiscount(offer)}</Cell>
            <Cell>{rupees(offer.minOrderPaise)}</Cell>
            <Cell>{offer.perUserLimit ? `${offer.perUserLimit} time(s)` : 'No limit'}</Cell>
            <Cell>{showDays(offer)}</Cell>
            <Cell>
              <div className="flex items-center gap-2">
                <Switch label={`${offer.title} is active`} on={offer.isActive} disabled={busy} onChange={(isActive) => onChange({ ...offer, isActive })} />
                <PhasePill phase={phaseOf(offer)} />
              </div>
            </Cell>
            <Cell className="whitespace-nowrap">
              <IconButton icon={Pencil} label={`Edit ${offer.title}`} onClick={() => onEdit(offer)} />
              <IconButton icon={Trash2} label={`Delete ${offer.title}`} tone="red" disabled={busy} onClick={() => onRemove(offer)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
    </>
  )
}

function CashbackForm({ offer, busy, onSave, onReset }: { offer?: CashbackDto; busy: boolean; onSave: (body: object) => void; onReset: () => void }) {
  const [title, setTitle] = useState(offer?.title ?? '')
  const [cashback, setCashback] = useState(() => toDiscountForm(offer))
  const [minOrder, setMinOrder] = useState(offer?.minOrderPaise ? inForm(offer.minOrderPaise) : '')
  const [perUserLimit, setPerUserLimit] = useState(String(offer?.perUserLimit ?? ''))
  const [isFirstOrderOnly, setFirstOrderOnly] = useState(offer?.isFirstOrderOnly ?? false)
  const [days, setDays] = useState(() => toDaysForm(offer))

  return (
    <Panel title={offer ? 'Edit Cashback Offer' : 'Create Cashback Offer'}>
      <form
        className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          onSave({
            title,
            ...fromDiscountForm(cashback),
            ...fromDaysForm(days),
            minOrderPaise: toPaise(minOrder || '0'),
            perUserLimit: perUserLimit ? Number(perUserLimit) : null,
            isFirstOrderOnly,
            isActive: offer?.isActive ?? true,
          })
        }}
      >
        <Field label="Title">
          <input required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekend cashback" className={box} />
        </Field>
        <DiscountFields word="Cashback" value={cashback} onChange={setCashback} />
        <RupeeField label="Minimum order (₹)" value={minOrder} onChange={setMinOrder} />
        <LimitField label="Times per customer" value={perUserLimit} onChange={setPerUserLimit} />
        <DayFields value={days} onChange={setDays} />
        <label className="flex items-center gap-2 text-sm text-slate-700 lg:col-span-3">
          <input type="checkbox" checked={isFirstOrderOnly} onChange={(e) => setFirstOrderOnly(e.target.checked)} /> Only the customer's first delivered order
        </label>
        <div className="flex gap-3 sm:col-span-2 lg:col-span-3">
          <button type="button" onClick={onReset} className={plainButton}>
            {offer ? 'Cancel' : 'Reset'}
          </button>
          <button type="submit" disabled={busy} className={button}>
            {offer ? 'Update' : 'Submit'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
