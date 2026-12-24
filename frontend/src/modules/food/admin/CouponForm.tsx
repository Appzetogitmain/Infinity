import { useState } from 'react'
import { couponSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import type { AdminCouponDto } from '@shared/contracts/food/marketing'
import { ActionError, box, Field, useAction, Window } from '../../../admin/look'
import { api, inForm, toBps, toPaise } from './parts'
import { fromBox, toBox } from './schedule'

const start = (coupon?: AdminCouponDto) => ({
  code: coupon?.code ?? '',
  type: coupon?.discountType ?? 'percent',
  discount: coupon ? inForm(coupon.discountType === 'percent' ? coupon.percentBps : coupon.flatPaise) : '',
  maxDiscount: coupon?.maxDiscountPaise ? inForm(coupon.maxDiscountPaise) : '',
  minOrder: coupon?.minOrderPaise ? inForm(coupon.minOrderPaise) : '',
  scope: coupon?.restaurantId ? 'selected' : 'all',
  restaurantId: coupon?.restaurantId ?? '',
  isFirstOrderOnly: coupon?.isFirstOrderOnly ?? false,
  usageLimit: String(coupon?.usageLimit ?? ''),
  perUserLimit: String(coupon?.perUserLimit ?? ''),
  startsAt: coupon?.startsAt ?? null,
  endsAt: coupon?.endsAt ?? null,
})

/** Adds a coupon, or changes one. */
export function CouponForm({
  coupon,
  restaurants,
  onClose,
  onSaved,
}: {
  coupon: AdminCouponDto | undefined
  restaurants: OwnedRestaurantDto[]
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(() => start(coupon))
  const set = (part: Partial<typeof form>) => setForm((now) => ({ ...now, ...part }))
  const isPercent = form.type === 'percent'
  const number = (value: string) => (value ? Number(value) : null)

  async function submit() {
    const body = {
      code: form.code,
      restaurantId: form.scope === 'selected' ? form.restaurantId : null,
      discountType: form.type,
      percentBps: isPercent ? toBps(form.discount) : 0,
      flatPaise: isPercent ? 0 : toPaise(form.discount),
      maxDiscountPaise: isPercent ? toPaise(form.maxDiscount) : 0,
      minOrderPaise: toPaise(form.minOrder),
      isFirstOrderOnly: form.isFirstOrderOnly,
      usageLimit: number(form.usageLimit),
      perUserLimit: number(form.perUserLimit),
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      isActive: coupon?.isActive ?? true,
    }
    const saved = await run(async () => {
      await api(`/coupons${coupon ? `/${coupon.id}` : ''}`, couponSchema, { method: coupon ? 'PUT' : 'POST', body })
      await onSaved()
    })
    if (saved) onClose()
  }

  return (
    <Window wide title={coupon ? 'Edit Coupon' : 'Create Coupon'} submit={coupon ? 'Update Coupon' : 'Create Coupon'} isBlocked={busy} onClose={onClose} onSubmit={() => void submit()}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Coupon Code">
          <input autoFocus required pattern="[A-Za-z0-9]{3,20}" title="3 to 20 letters and numbers" placeholder="NEWUSER50" value={form.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className={box} />
        </Field>
        <Field label="Discount Type">
          <select value={form.type} onChange={(e) => set({ type: e.target.value as typeof form.type, discount: '', maxDiscount: '' })} className={box}>
            <option value="percent">Percentage</option>
            <option value="flat">Flat Amount</option>
          </select>
        </Field>
        <Field label={isPercent ? 'Discount (%)' : 'Discount Amount (₹)'}>
          <input type="number" required min={0.01} max={isPercent ? 100 : 100000} step={0.01} placeholder={isPercent ? '20' : '100'} value={form.discount} onChange={(e) => set({ discount: e.target.value })} className={box} />
        </Field>
        <Field label="Max Discount (₹)" note={isPercent ? '0 is no limit.' : 'Only for a percentage.'}>
          <input type="number" required={isPercent} disabled={!isPercent} min={0} max={100000} step={0.01} placeholder="100" value={form.maxDiscount} onChange={(e) => set({ maxDiscount: e.target.value })} className={box} />
        </Field>
        <Field label="Min Order Value (₹)">
          <input type="number" min={0} max={100000} step={0.01} placeholder="199" value={form.minOrder} onChange={(e) => set({ minOrder: e.target.value })} className={box} />
        </Field>
        <Field label="Customer Scope">
          <select value={form.isFirstOrderOnly ? 'first' : 'all'} onChange={(e) => set({ isFirstOrderOnly: e.target.value === 'first' })} className={box}>
            <option value="all">All Users</option>
            <option value="first">First order only</option>
          </select>
        </Field>
        <Field label="Restaurant Scope">
          <select value={form.scope} onChange={(e) => set({ scope: e.target.value, restaurantId: '' })} className={box}>
            <option value="all">All Restaurants</option>
            <option value="selected">Selected Restaurant</option>
          </select>
        </Field>
        {form.scope === 'selected' && (
          <Field label="Select Restaurant">
            <select required value={form.restaurantId} onChange={(e) => set({ restaurantId: e.target.value })} className={box}>
              <option value="">Choose a restaurant</option>
              {coupon?.restaurantId && !restaurants.some((one) => one.id === coupon.restaurantId) && (
                <option value={coupon.restaurantId}>The restaurant it has now</option>
              )}
              {restaurants.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Usage Limit (all customers)">
          <input type="number" min={1} step={1} placeholder="No limit" value={form.usageLimit} onChange={(e) => set({ usageLimit: e.target.value })} className={box} />
        </Field>
        <Field label="Per User Limit">
          <input type="number" min={1} step={1} placeholder="No limit" value={form.perUserLimit} onChange={(e) => set({ perUserLimit: e.target.value })} className={box} />
        </Field>
        <Field label="Start Date (Optional)">
          <input type="datetime-local" value={toBox(form.startsAt)} onChange={(e) => set({ startsAt: fromBox(e.target.value) })} className={box} />
        </Field>
        <Field label="Expiry Date (Optional)">
          <input type="datetime-local" min={toBox(form.startsAt) || undefined} value={toBox(form.endsAt)} onChange={(e) => set({ endsAt: fromBox(e.target.value) })} className={box} />
        </Field>
      </div>
      <ActionError error={error} />
    </Window>
  )
}
