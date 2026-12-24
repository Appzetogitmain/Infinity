import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { couponSchema, ownedRestaurantSchema } from '@shared/contracts/food'
import { adminCouponSchema, type AdminCouponDto } from '@shared/contracts/food/marketing'
import { ActionError, AddButton, Cell, IconButton, Pill, SearchBox, Switch, TableCard, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { CouponForm } from './CouponForm'
import { api, dateTime, Note, rupees } from './parts'
import { stageOf } from './schedule'

const listSchema = z.array(adminCouponSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const fetchPage = async () => {
  const [coupons, restaurants] = await Promise.all([
    api('/coupons', listSchema),
    api('/restaurants?status=approved', restaurantsSchema),
  ])
  return { coupons, restaurants }
}

const discountOf = (coupon: AdminCouponDto) =>
  coupon.discountType === 'flat'
    ? `${rupees(coupon.flatPaise)} OFF`
    : `${coupon.percentBps / 100}% OFF${coupon.maxDiscountPaise ? ` (up to ${rupees(coupon.maxDiscountPaise)})` : ''}`

export function CouponsPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  /** The coupon in the form. "new" is an empty form. */
  const [open, setOpen] = useState<AdminCouponDto | 'new'>()

  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await state.reload()
    })
  const remove = ({ id, code }: AdminCouponDto) => {
    if (window.confirm(`Delete the coupon ${code}? This cannot be undone.`)) {
      change(() => api(`/coupons/${id}`, z.null(), { method: 'DELETE' }))
    }
  }

  return (
    <LoadState {...state}>
      {({ coupons, restaurants }) => {
        const shopOf = ({ restaurantId }: AdminCouponDto) =>
          restaurantId ? (restaurants.find((one) => one.id === restaurantId)?.name ?? 'One restaurant') : 'All Restaurants'
        const wanted = query.trim().toLowerCase()
        const shown = coupons.filter((coupon) => `${coupon.code} ${shopOf(coupon)}`.toLowerCase().includes(wanted))
        return (
          <div className="space-y-6">
            <Toolbar note="The platform pays for the discount of a coupon, not the restaurant.">
              <SearchBox label="Search by restaurant or code" value={query} onChange={setQuery} />
              <AddButton label="Add Coupon" onClick={() => setOpen('new')} />
            </Toolbar>
            <ActionError error={error} />
            <CouponTable
              coupons={shown}
              busy={busy}
              shopOf={shopOf}
              onActive={(coupon, isActive) =>
                change(() => api(`/coupons/${coupon.id}`, couponSchema, { method: 'PUT', body: { ...coupon, isActive } }))
              }
              onListed={({ id }, isListed) => change(() => api(`/coupons/${id}/listed`, z.null(), { method: 'PUT', body: { isListed } }))}
              onEdit={setOpen}
              onRemove={remove}
            />
            <Note>
              Show In App: when off, the app does not list the coupon, but its code still works. A coupon that orders have used cannot be
              deleted: switch it off.
            </Note>
            {open && (
              <CouponForm
                coupon={open === 'new' ? undefined : open}
                restaurants={restaurants}
                onClose={() => setOpen(undefined)}
                onSaved={state.reload}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

function CouponTable({
  coupons,
  busy,
  shopOf,
  onActive,
  onListed,
  onEdit,
  onRemove,
}: {
  coupons: AdminCouponDto[]
  busy: boolean
  shopOf: (coupon: AdminCouponDto) => string
  onActive: (coupon: AdminCouponDto, isActive: boolean) => void
  onListed: (coupon: AdminCouponDto, isListed: boolean) => void
  onEdit: (coupon: AdminCouponDto) => void
  onRemove: (coupon: AdminCouponDto) => void
}) {
  const { shown, start, pager } = usePager(coupons)
  return (
    <TableCard
      columns={['SI', 'Restaurant', 'Coupon Code', 'Customer Scope', 'Discount', 'Min Order', 'Usage', 'Status', 'Show In App', 'Valid Until', 'Actions']}
      isEmpty={!coupons.length}
      empty="No Coupons Found"
      emptyNote="Try another search, or add a coupon."
      footer={pager}
    >
      {shown.map((coupon, index) => {
        const isUsedUp = coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit
        const stage = stageOf(coupon)
        return (
          <tr key={coupon.id} className="whitespace-nowrap hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell className="font-medium">{shopOf(coupon)}</Cell>
            <Cell>
              <span className="rounded bg-blue-50 px-2 py-1 font-mono font-semibold text-blue-600">{coupon.code}</span>
            </Cell>
            <Cell>
              <Pill tone={coupon.isFirstOrderOnly ? 'violet' : 'grey'}>{coupon.isFirstOrderOnly ? 'First order only' : 'All Users'}</Pill>
            </Cell>
            <Cell>{discountOf(coupon)}</Cell>
            <Cell>{coupon.minOrderPaise ? rupees(coupon.minOrderPaise) : '—'}</Cell>
            <Cell>
              {coupon.usedCount} / {coupon.usageLimit ?? '∞'}
              {coupon.perUserLimit && <span className="block text-xs text-slate-500">{coupon.perUserLimit} per customer</span>}
            </Cell>
            <Cell>
              <div className="flex items-center gap-2">
                <Switch on={coupon.isActive} label={`${coupon.code} is active`} disabled={busy} onChange={(isOn) => onActive(coupon, isOn)} />
                {isUsedUp ? <Pill tone="red">Used up</Pill> : <Pill tone={stage.tone}>{stage.label}</Pill>}
              </div>
            </Cell>
            <Cell>
              <Switch on={coupon.isListed} label={`${coupon.code} is shown in the app`} disabled={busy} onChange={(isOn) => onListed(coupon, isOn)} />
            </Cell>
            <Cell>{coupon.endsAt ? dateTime(coupon.endsAt) : 'No expiry'}</Cell>
            <Cell>
              <IconButton icon={Pencil} label={`Edit ${coupon.code}`} onClick={() => onEdit(coupon)} />
              <IconButton
                icon={Trash2}
                tone="red"
                label={coupon.usedCount ? 'Orders have used it: switch it off instead' : `Delete ${coupon.code}`}
                disabled={busy || coupon.usedCount > 0}
                onClick={() => onRemove(coupon)}
              />
            </Cell>
          </tr>
        )
      })}
    </TableCard>
  )
}
