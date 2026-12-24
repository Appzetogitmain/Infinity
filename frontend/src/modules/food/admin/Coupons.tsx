import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { couponSchema, ownedRestaurantSchema, type CouponDto } from '@shared/contracts/food'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, DataTable, dateTime, Field, rupees, toPaise, useAction } from './parts'

const listSchema = z.array(couponSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const fetchPage = async () => {
  const [coupons, restaurants] = await Promise.all([
    api('/coupons', listSchema),
    api('/restaurants?status=approved', restaurantsSchema),
  ])
  return { coupons, restaurants }
}

const isoOrNull = (value: FormDataEntryValue | null) => (value ? new Date(String(value)).toISOString() : null)
const numberOrNull = (value: FormDataEntryValue | null) => (value ? Number(value) : null)

export function CouponsPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [type, setType] = useState<'percent' | 'flat'>('percent')

  const save = (body: object, id?: string) =>
    run(async () => {
      await api(`/coupons${id ? `/${id}` : ''}`, couponSchema, { method: id ? 'PUT' : 'POST', body })
      await state.reload()
    })
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const paise = (name: string) => toPaise(String(data.get(name) || 0))
    const saved = await save({
      code: data.get('code'),
      restaurantId: data.get('restaurantId') || null,
      discountType: type,
      percentBps: type === 'percent' ? paise('discount') : 0,
      flatPaise: type === 'flat' ? paise('discount') : 0,
      maxDiscountPaise: type === 'percent' ? paise('maxDiscount') : 0,
      minOrderPaise: paise('minOrder'),
      isFirstOrderOnly: data.has('firstOnly'),
      usageLimit: numberOrNull(data.get('usageLimit')),
      perUserLimit: numberOrNull(data.get('perUserLimit')),
      startsAt: isoOrNull(data.get('startsAt')),
      endsAt: isoOrNull(data.get('endsAt')),
    })
    if (saved) form.reset()
  }
  const discount = (c: CouponDto) =>
    c.discountType === 'flat'
      ? rupees(c.flatPaise)
      : `${c.percentBps / 100}%${c.maxDiscountPaise ? ` up to ${rupees(c.maxDiscountPaise)}` : ''}`

  return (
    <LoadState {...state}>
      {({ coupons, restaurants }) => (
        <>
          <Section title="Add a coupon" note="The platform pays for the discount, not the restaurant">
            <form onSubmit={add} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Code">
                <input name="code" required minLength={3} maxLength={20} className={`${control} uppercase`} />
              </Field>
              <Field label="Restaurant">
                <select name="restaurantId" className={control}>
                  <option value="">All restaurants</option>
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Type">
                <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className={control}>
                  <option value="percent">Percent off</option>
                  <option value="flat">Rupees off</option>
                </select>
              </Field>
              <Field label={type === 'percent' ? 'Discount (%)' : 'Discount (₹)'}>
                <input name="discount" type="number" required min={0.01} max={type === 'percent' ? 100 : undefined} step={0.01} className={control} />
              </Field>
              {type === 'percent' && (
                <Field label="Largest discount (₹)">
                  <input name="maxDiscount" type="number" min={0} step={0.01} placeholder="No limit" className={control} />
                </Field>
              )}
              <Field label="Minimum order (₹)">
                <input name="minOrder" type="number" min={0} step={0.01} placeholder="0" className={control} />
              </Field>
              <Field label="Total uses">
                <input name="usageLimit" type="number" min={1} placeholder="No limit" className={control} />
              </Field>
              <Field label="Uses per customer">
                <input name="perUserLimit" type="number" min={1} placeholder="No limit" className={control} />
              </Field>
              <Field label="Starts">
                <input name="startsAt" type="datetime-local" className={control} />
              </Field>
              <Field label="Ends">
                <input name="endsAt" type="datetime-local" className={control} />
              </Field>
              <label className="flex h-10 items-center gap-2 text-sm">
                <input name="firstOnly" type="checkbox" /> First order only
              </label>
              <button type="submit" disabled={busy} className={button}>
                Add
              </button>
            </form>
            <ActionError error={error} />
          </Section>
          <DataTable
            columns={['Coupon Code', 'Restaurant', 'Discount', 'Min Order', 'Used', 'Ends', 'Active']}
            rows={coupons.map(({ id, usedCount, ...coupon }) => ({
              key: id,
              search: coupon.code,
              cells: [
                coupon.code,
                restaurants.find((r) => r.id === coupon.restaurantId)?.name ?? (coupon.restaurantId ? 'One restaurant' : 'All'),
                discount({ id, usedCount, ...coupon }),
                rupees(coupon.minOrderPaise),
                `${usedCount}${coupon.usageLimit ? ` of ${coupon.usageLimit}` : ''}`,
                coupon.endsAt ? dateTime(coupon.endsAt) : 'Never',
                <Switch
                  label={`${coupon.code} is active`}
                  checked={coupon.isActive}
                  disabled={busy}
                  onChange={(isActive) => void save({ ...coupon, isActive }, id)}
                />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}
