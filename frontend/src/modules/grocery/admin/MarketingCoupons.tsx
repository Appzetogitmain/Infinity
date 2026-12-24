import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { adminStoreSchema, type AdminStoreDto } from '@shared/contracts/grocery'
import { couponSchema, type CouponDto } from '@shared/contracts/grocery/marketing'
import { AddButton, box, button, Cell, IconButton, Panel, plainButton, SearchBox, Switch, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import {
  DayFields, DiscountFields, fromDaysForm, fromDiscountForm, LimitField, phaseOf, PhasePill, RupeeField, showDay, showDiscount, toDaysForm, toDiscountForm, useRows,
} from './MarketingParts'
import { ActionError, api, Field, inForm, Note, rupees, toPaise } from './parts'

const storesSchema = z.array(adminStoreSchema)
const fetchStores = () => api('/stores', storesSchema)

export function CouponsPage() {
  const stores = useLoad(fetchStores)
  return <LoadState {...stores}>{(rows) => <Coupons stores={rows} />}</LoadState>
}

function Coupons({ stores }: { stores: AdminStoreDto[] }) {
  const { state, busy, error, save, remove } = useRows('/coupons', couponSchema)
  const [open, setOpen] = useState<CouponDto | 'new'>()

  return (
    <div className="space-y-6">
      <Note>Checkout does not take Grocery coupons yet: a customer cannot use a code from here until it is connected to the cart.</Note>
      <Toolbar note="A code works at one store or at every store.">
        <AddButton label="Add Coupon" onClick={() => setOpen('new')} />
      </Toolbar>
      {open && (
        <CouponForm
          key={open === 'new' ? 'new' : open.id}
          coupon={open === 'new' ? undefined : state.data?.find((row) => row.id === open.id)}
          stores={stores}
          busy={busy}
          onClose={() => setOpen(undefined)}
          onSave={(body) => void save(body, open === 'new' ? undefined : open.id).then((ok) => ok && setOpen(undefined))}
        />
      )}
      <ActionError error={error} />
      <LoadState {...state}>
        {(coupons) => (
          <CouponTable
            coupons={coupons}
            stores={stores}
            busy={busy}
            onChange={(coupon) => void save(coupon, coupon.id)}
            onEdit={(coupon) => {
              setOpen(coupon)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onRemove={(coupon) =>
              void remove(coupon.id, `Delete the coupon ${coupon.code}? This cannot be undone.`).then(
                (ok) => ok && open !== 'new' && open?.id === coupon.id && setOpen(undefined)
              )
            }
          />
        )}
      </LoadState>
    </div>
  )
}

function CouponTable({
  coupons,
  stores,
  busy,
  onChange,
  onEdit,
  onRemove,
}: {
  coupons: CouponDto[]
  stores: AdminStoreDto[]
  busy: boolean
  onChange: (coupon: CouponDto) => void
  onEdit: (coupon: CouponDto) => void
  onRemove: (coupon: CouponDto) => void
}) {
  const [query, setQuery] = useState('')
  const nameOf = (id: string | null) => (id ? (stores.find((store) => store.id === id)?.name ?? 'A removed store') : 'All Sellers')
  const found = coupons.filter((c) => `${c.code} ${nameOf(c.storeId)}`.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown, start, pager } = usePager(found)
  return (
    <>
      <Toolbar note={`${found.length} ${found.length === 1 ? 'offer' : 'offers'}`}>
        <SearchBox label="Search by seller or code" value={query} onChange={setQuery} />
      </Toolbar>
      <TableCard
        columns={['SI', 'Seller', 'Coupon Code', 'Customer Scope', 'Discount', 'Min Order', 'Usage', 'Status', 'Show In Cart', 'Valid Until', 'Actions']}
        isEmpty={!found.length}
        empty="No offers found"
        emptyNote={query ? 'No offers match your search.' : 'No offers have been created yet.'}
        footer={pager}
      >
        {shown.map((coupon, index) => (
          <tr key={coupon.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>{nameOf(coupon.storeId)}</Cell>
            <Cell className="font-semibold text-slate-900">{coupon.code}</Cell>
            <Cell>{coupon.isFirstOrderOnly ? 'First-time Users' : 'All Users'}</Cell>
            <Cell>{showDiscount(coupon)}</Cell>
            <Cell>{coupon.minOrderPaise ? rupees(coupon.minOrderPaise) : '—'}</Cell>
            <Cell>
              {coupon.usedCount} / {coupon.usageLimit ?? '∞'}
            </Cell>
            <Cell>
              <div className="flex items-center gap-2">
                <Switch label={`${coupon.code} is active`} on={coupon.isActive} disabled={busy} onChange={(isActive) => onChange({ ...coupon, isActive })} />
                <PhasePill phase={phaseOf(coupon)} />
              </div>
            </Cell>
            <Cell>
              <Switch
                label={`${coupon.code} is shown in the cart`}
                on={coupon.showInCart}
                disabled={busy}
                onChange={(showInCart) => onChange({ ...coupon, showInCart })}
              />
            </Cell>
            <Cell className="whitespace-nowrap">{showDay(coupon.endDay) || 'No expiry'}</Cell>
            <Cell className="whitespace-nowrap">
              <IconButton icon={Pencil} label={`Edit ${coupon.code}`} onClick={() => onEdit(coupon)} />
              <IconButton icon={Trash2} label={`Delete ${coupon.code}`} tone="red" disabled={busy} onClick={() => onRemove(coupon)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
    </>
  )
}

function CouponForm({
  coupon,
  stores,
  busy,
  onSave,
  onClose,
}: {
  coupon?: CouponDto
  stores: AdminStoreDto[]
  busy: boolean
  onSave: (body: object) => void
  onClose: () => void
}) {
  const [form, setForm] = useState({
    code: coupon?.code ?? '',
    storeId: coupon?.storeId ?? '',
    minOrder: coupon?.minOrderPaise ? inForm(coupon.minOrderPaise) : '',
    usageLimit: String(coupon?.usageLimit ?? ''),
    perUserLimit: String(coupon?.perUserLimit ?? ''),
    isFirstOrderOnly: coupon?.isFirstOrderOnly ?? false,
  })
  const [discount, setDiscount] = useState(() => toDiscountForm(coupon))
  const [days, setDays] = useState(() => toDaysForm(coupon))
  const set = (part: Partial<typeof form>) => setForm({ ...form, ...part })
  const numberOrNull = (value: string) => (value ? Number(value) : null)

  return (
    <Panel title={coupon ? `Edit Coupon ${coupon.code}` : 'Create Coupon'}>
      <form
        className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          onSave({
            code: form.code,
            storeId: form.storeId || null,
            ...fromDiscountForm(discount),
            ...fromDaysForm(days),
            minOrderPaise: toPaise(form.minOrder || '0'),
            usageLimit: numberOrNull(form.usageLimit),
            perUserLimit: numberOrNull(form.perUserLimit),
            isFirstOrderOnly: form.isFirstOrderOnly,
            showInCart: coupon?.showInCart ?? true,
            isActive: coupon?.isActive ?? true,
          })
        }}
      >
        <Field label="Coupon code">
          <input required minLength={3} maxLength={20} value={form.code} onChange={(e) => set({ code: e.target.value })} placeholder="e.g. NEWUSER50" className={`${box} uppercase`} />
        </Field>
        <DiscountFields word="Discount" value={discount} onChange={setDiscount} />
        <Field label="Customer scope">
          <select value={form.isFirstOrderOnly ? 'first' : 'all'} onChange={(e) => set({ isFirstOrderOnly: e.target.value === 'first' })} className={box}>
            <option value="all">All Users</option>
            <option value="first">First-time Users</option>
          </select>
        </Field>
        <Field label="Seller scope">
          <select value={form.storeId} onChange={(e) => set({ storeId: e.target.value })} className={box}>
            <option value="">All Sellers</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </Field>
        <DayFields value={days} onChange={setDays} />
        <RupeeField label="Min order value (₹)" value={form.minOrder} onChange={(minOrder) => set({ minOrder })} />
        <LimitField label="Usage limit (all customers)" value={form.usageLimit} onChange={(usageLimit) => set({ usageLimit })} />
        <LimitField label="Per user limit" value={form.perUserLimit} onChange={(perUserLimit) => set({ perUserLimit })} />
        <div className="flex gap-3 sm:col-span-2 lg:col-span-3">
          <button type="submit" disabled={busy} className={button}>
            {coupon ? 'Update Coupon' : 'Create Coupon'}
          </button>
          <button type="button" onClick={onClose} className={plainButton}>
            Close
          </button>
        </div>
      </form>
    </Panel>
  )
}
