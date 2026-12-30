import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { ownedSalonSchema, type OwnedSalonDto } from '@shared/contracts/beauty'
import { beautyCouponInputSchema, beautyCouponSchema, couponUses, type BeautyCouponDto, type BeautyCouponInput } from '@shared/contracts/beauty/coupons'
import { inForm, rupees, toPaise } from '../../../admin/kit'
import { ActionError, AddButton, box, Cell, Field, IconButton, Pill, SearchBox, Switch, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'

const useNames: Record<BeautyCouponDto['usedFor'], string> = { all: 'Services and products', visit: 'Services', product: 'Products' }
const fetchPage = async () => {
  const [coupons, salons] = await Promise.all([api('/coupons', z.array(beautyCouponSchema)), api('/salons?status=approved', z.array(ownedSalonSchema))])
  return { coupons, salons }
}
const discountOf = (coupon: BeautyCouponDto) =>
  coupon.discountType === 'flat' ? `${rupees(coupon.flatPaise)} off` : `${coupon.percentBps / 100}% off${coupon.maxDiscountPaise ? `, up to ${rupees(coupon.maxDiscountPaise)}` : ''}`

export function CouponsPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<BeautyCouponDto | 'new'>()
  const query = search.trim().toUpperCase()
  const rows = (state.data?.coupons ?? []).filter(({ code, salonName }) => `${code} ${salonName}`.toUpperCase().includes(query))
  const { shown, pager } = usePager(rows)
  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await state.reload()
    })
  const save = (coupon: BeautyCouponDto, part: Partial<BeautyCouponInput>) =>
    change(() => api(`/coupons/${coupon.id}`, beautyCouponSchema, { method: 'PUT', body: beautyCouponInputSchema.parse({ ...coupon, ...part }) }))
  const remove = ({ id, code }: BeautyCouponDto) => {
    if (window.confirm(`Delete the coupon ${code}? This cannot be undone.`)) change(() => api(`/coupons/${id}`, z.null(), { method: 'DELETE' }))
  }
  return (
    <LoadState {...state}>
      {({ salons }) => (
        <div className="space-y-6">
          <Toolbar note="The platform pays for the discount, not the salon. Coupons work for services and products, not for packages and courses.">
            <SearchBox label="Search by code or salon" value={search} onChange={setSearch} />
            <AddButton label="Add Coupon" onClick={() => setOpen('new')} />
          </Toolbar>
          <ActionError error={error} />
          <TableCard columns={['Code', 'Discount', 'For', 'Salon', 'From', 'Used', 'Valid until', 'Active', 'Show in app', 'Actions']} isEmpty={!rows.length} empty="No coupons found" footer={pager}>
            {shown.map((coupon) => {
              const isOver = coupon.endsAt !== null && new Date(coupon.endsAt) <= new Date()
              return (
                <tr key={coupon.id}>
                  <Cell className="font-mono font-semibold">{coupon.code}</Cell>
                  <Cell>{discountOf(coupon)}</Cell>
                  <Cell>{useNames[coupon.usedFor]}{coupon.isFirstOrderOnly && <><br /><Pill tone="violet">First booking only</Pill></>}</Cell>
                  <Cell>{coupon.salonId ? coupon.salonName : 'Every salon'}</Cell>
                  <Cell>{coupon.minOrderPaise ? rupees(coupon.minOrderPaise) : '—'}</Cell>
                  <Cell>{coupon.usedCount} / {coupon.usageLimit ?? '∞'}</Cell>
                  <Cell>{coupon.endsAt ? when(coupon.endsAt) : 'No end'}{isOver && <><br /><Pill tone="red">Over</Pill></>}</Cell>
                  <Cell><Switch on={coupon.isActive} label={`${coupon.code} is active`} disabled={busy} onChange={(isActive) => save(coupon, { isActive })} /></Cell>
                  <Cell><Switch on={coupon.isListed} label={`${coupon.code} is shown in the app`} disabled={busy} onChange={(isListed) => save(coupon, { isListed })} /></Cell>
                  <Cell className="whitespace-nowrap">
                    <IconButton icon={Pencil} label={`Edit ${coupon.code}`} onClick={() => setOpen(coupon)} />
                    <IconButton icon={Trash2} tone="red" label={coupon.usedCount ? 'It has been used: switch it off instead' : `Delete ${coupon.code}`} disabled={busy || coupon.usedCount > 0} onClick={() => remove(coupon)} />
                  </Cell>
                </tr>
              )
            })}
          </TableCard>
          {open && <Form coupon={open === 'new' ? undefined : open} salons={salons} onClose={() => setOpen(undefined)} onSaved={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

/** The first and the last moment of a day in India. */
const dayIn = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '')
const momentOf = (day: string, time: string) => (day ? new Date(`${day}T${time}+05:30`).toISOString() : null)

function Form({ coupon, salons, onClose, onSaved }: { coupon?: BeautyCouponDto | undefined; salons: OwnedSalonDto[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({
    code: coupon?.code ?? '', salonId: coupon?.salonId ?? '', usedFor: coupon?.usedFor ?? 'all', discountType: coupon?.discountType ?? 'percent',
    off: coupon ? inForm(coupon.discountType === 'flat' ? coupon.flatPaise : coupon.percentBps) : '', max: coupon?.maxDiscountPaise ? inForm(coupon.maxDiscountPaise) : '',
    min: coupon?.minOrderPaise ? inForm(coupon.minOrderPaise) : '', usageLimit: String(coupon?.usageLimit ?? ''), perUserLimit: String(coupon?.perUserLimit ?? ''),
    from: dayIn(coupon?.startsAt), to: dayIn(coupon?.endsAt), isFirstOrderOnly: coupon?.isFirstOrderOnly ?? false,
  })
  const set = (part: Partial<typeof values>) => setValues({ ...values, ...part })
  const isFlat = values.discountType === 'flat'
  const save = () =>
    void run(async () => {
      const body = {
        code: values.code, salonId: values.salonId || null, usedFor: values.usedFor, discountType: values.discountType,
        percentBps: isFlat ? 0 : toPaise(values.off), flatPaise: isFlat ? toPaise(values.off) : 0, maxDiscountPaise: isFlat ? 0 : toPaise(values.max),
        minOrderPaise: toPaise(values.min), usageLimit: Number(values.usageLimit) || null, perUserLimit: Number(values.perUserLimit) || null,
        startsAt: momentOf(values.from, '00:00:00'), endsAt: momentOf(values.to, '23:59:59'), isFirstOrderOnly: values.isFirstOrderOnly,
        isListed: coupon?.isListed ?? true, isActive: coupon?.isActive ?? true,
      }
      await api(coupon ? `/coupons/${coupon.id}` : '/coupons', beautyCouponSchema, { method: coupon ? 'PUT' : 'POST', body })
      await onSaved()
      onClose()
    })
  const number = (label: string, name: 'off' | 'max' | 'min' | 'usageLimit' | 'perUserLimit', step: number, note?: string) => (
    <Field label={label} {...(note ? { note } : {})}>
      <input type="number" min={0} step={step} required={name === 'off'} value={values[name]} onChange={(e) => set({ [name]: e.target.value })} className={box} />
    </Field>
  )
  return (
    <Window title={coupon ? `Coupon ${coupon.code}` : 'Add a coupon'} onClose={onClose} onSubmit={save} isBlocked={busy || !values.code.trim() || !values.off} wide>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Code"><input required maxLength={20} value={values.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className={box} /></Field>
        <Field label="Salon">
          <select value={values.salonId} onChange={(e) => set({ salonId: e.target.value })} className={box}>
            <option value="">Every salon</option>
            {coupon?.salonId && !salons.some(({ id }) => id === coupon.salonId) && <option value={coupon.salonId}>{coupon.salonName}</option>}
            {salons.map(({ id, name, city }) => <option key={id} value={id}>{name}, {city}</option>)}
          </select>
        </Field>
        <Field label="Works for">
          <select value={values.usedFor} onChange={(e) => set({ usedFor: e.target.value as typeof values.usedFor })} className={box}>
            {couponUses.map((one) => <option key={one} value={one}>{useNames[one]}</option>)}
          </select>
        </Field>
        <Field label="Discount">
          <select value={values.discountType} onChange={(e) => set({ discountType: e.target.value as typeof values.discountType })} className={box}>
            <option value="percent">Percent</option>
            <option value="flat">Fixed amount</option>
          </select>
        </Field>
        {number(isFlat ? 'Amount off (₹)' : 'Percent off (%)', 'off', 0.01)}
        {!isFlat && number('At most (₹)', 'max', 0.01, 'Empty: no limit.')}
        {number('Smallest booking or order (₹)', 'min', 0.01, 'Without travel and delivery.')}
        {number('Uses for everybody together', 'usageLimit', 1, 'Empty: no limit.')}
        {number('Uses for one customer', 'perUserLimit', 1, 'Empty: no limit.')}
        <Field label="From"><input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} className={box} /></Field>
        <Field label="Until, that day included"><input type="date" min={values.from} value={values.to} onChange={(e) => set({ to: e.target.value })} className={box} /></Field>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={values.isFirstOrderOnly} onChange={(e) => set({ isFirstOrderOnly: e.target.checked })} /> Only for the first booking or order of a customer</label>
      <ActionError error={error} />
    </Window>
  )
}
