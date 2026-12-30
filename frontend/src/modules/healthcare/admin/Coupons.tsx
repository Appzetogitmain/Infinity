import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { ownedPlaceSchema, type OwnedPlaceDto } from '@shared/contracts/healthcare'
import { healthCouponInputSchema, healthCouponSchema, couponUses, type HealthCouponDto, type HealthCouponInput } from '@shared/contracts/healthcare/coupons'
import { inForm, rupees, toPaise } from '../../../admin/kit'
import { ActionError, AddButton, box, Cell, Field, IconButton, Pill, SearchBox, Switch, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'

const useNames: Record<HealthCouponDto['usedFor'], string> = { all: 'Every appointment', doctor: 'Doctors', care: 'Home care and check-ups' }
const fetchPage = async () => {
  const [coupons, places] = await Promise.all([api('/coupons', z.array(healthCouponSchema)), api('/places?status=approved', z.array(ownedPlaceSchema))])
  return { coupons, places }
}
const discountOf = (coupon: HealthCouponDto) =>
  coupon.discountType === 'flat' ? `${rupees(coupon.flatPaise)} off` : `${coupon.percentBps / 100}% off${coupon.maxDiscountPaise ? `, up to ${rupees(coupon.maxDiscountPaise)}` : ''}`

export function CouponsPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<HealthCouponDto | 'new'>()
  const query = search.trim().toUpperCase()
  const rows = (state.data?.coupons ?? []).filter(({ code, placeName }) => `${code} ${placeName}`.toUpperCase().includes(query))
  const { shown, pager } = usePager(rows)
  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await state.reload()
    })
  const save = (coupon: HealthCouponDto, part: Partial<HealthCouponInput>) =>
    change(() => api(`/coupons/${coupon.id}`, healthCouponSchema, { method: 'PUT', body: healthCouponInputSchema.parse({ ...coupon, ...part }) }))
  const remove = ({ id, code }: HealthCouponDto) => {
    if (window.confirm(`Delete the coupon ${code}? This cannot be undone.`)) change(() => api(`/coupons/${id}`, z.null(), { method: 'DELETE' }))
  }
  return (
    <LoadState {...state}>
      {({ places }) => (
        <div className="space-y-6">
          <Toolbar note="The platform pays for the discount, not the clinic.">
            <SearchBox label="Search by code or clinic" value={search} onChange={setSearch} />
            <AddButton label="Add Coupon" onClick={() => setOpen('new')} />
          </Toolbar>
          <ActionError error={error} />
          <TableCard columns={['Code', 'Discount', 'For', 'Clinic', 'From', 'Used', 'Valid until', 'Active', 'Show in app', 'Actions']} isEmpty={!rows.length} empty="No coupons found" footer={pager}>
            {shown.map((coupon) => {
              const isOver = coupon.endsAt !== null && new Date(coupon.endsAt) <= new Date()
              return (
                <tr key={coupon.id}>
                  <Cell className="font-mono font-semibold">{coupon.code}</Cell>
                  <Cell>{discountOf(coupon)}</Cell>
                  <Cell>{useNames[coupon.usedFor]}{coupon.isFirstOrderOnly && <><br /><Pill tone="violet">First appointment only</Pill></>}</Cell>
                  <Cell>{coupon.placeId ? coupon.placeName : 'Every clinic'}</Cell>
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
          {open && <Form coupon={open === 'new' ? undefined : open} places={places} onClose={() => setOpen(undefined)} onSaved={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

/** The first and the last moment of a day in India. */
const dayIn = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '')
const momentOf = (day: string, time: string) => (day ? new Date(`${day}T${time}+05:30`).toISOString() : null)

function Form({ coupon, places, onClose, onSaved }: { coupon?: HealthCouponDto | undefined; places: OwnedPlaceDto[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({
    code: coupon?.code ?? '', placeId: coupon?.placeId ?? '', usedFor: coupon?.usedFor ?? 'all', discountType: coupon?.discountType ?? 'percent',
    off: coupon ? inForm(coupon.discountType === 'flat' ? coupon.flatPaise : coupon.percentBps) : '', max: coupon?.maxDiscountPaise ? inForm(coupon.maxDiscountPaise) : '',
    min: coupon?.minOrderPaise ? inForm(coupon.minOrderPaise) : '', usageLimit: String(coupon?.usageLimit ?? ''), perUserLimit: String(coupon?.perUserLimit ?? ''),
    from: dayIn(coupon?.startsAt), to: dayIn(coupon?.endsAt), isFirstOrderOnly: coupon?.isFirstOrderOnly ?? false,
  })
  const set = (part: Partial<typeof values>) => setValues({ ...values, ...part })
  const isFlat = values.discountType === 'flat'
  const save = () =>
    void run(async () => {
      const body = {
        code: values.code, placeId: values.placeId || null, usedFor: values.usedFor, discountType: values.discountType,
        percentBps: isFlat ? 0 : toPaise(values.off), flatPaise: isFlat ? toPaise(values.off) : 0, maxDiscountPaise: isFlat ? 0 : toPaise(values.max),
        minOrderPaise: toPaise(values.min), usageLimit: Number(values.usageLimit) || null, perUserLimit: Number(values.perUserLimit) || null,
        startsAt: momentOf(values.from, '00:00:00'), endsAt: momentOf(values.to, '23:59:59'), isFirstOrderOnly: values.isFirstOrderOnly,
        isListed: coupon?.isListed ?? true, isActive: coupon?.isActive ?? true,
      }
      await api(coupon ? `/coupons/${coupon.id}` : '/coupons', healthCouponSchema, { method: coupon ? 'PUT' : 'POST', body })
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
        <Field label="Clinic">
          <select value={values.placeId} onChange={(e) => set({ placeId: e.target.value })} className={box}>
            <option value="">Every clinic</option>
            {coupon?.placeId && !places.some(({ id }) => id === coupon.placeId) && <option value={coupon.placeId}>{coupon.placeName}</option>}
            {places.map(({ id, name, city }) => <option key={id} value={id}>{name}, {city}</option>)}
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
        {number('Smallest fee (₹)', 'min', 0.01)}
        {number('Uses for everybody together', 'usageLimit', 1, 'Empty: no limit.')}
        {number('Uses for one customer', 'perUserLimit', 1, 'Empty: no limit.')}
        <Field label="From"><input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} className={box} /></Field>
        <Field label="Until, that day included"><input type="date" min={values.from} value={values.to} onChange={(e) => set({ to: e.target.value })} className={box} /></Field>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={values.isFirstOrderOnly} onChange={(e) => set({ isFirstOrderOnly: e.target.checked })} /> Only for the first appointment of a customer</label>
      <ActionError error={error} />
    </Window>
  )
}
