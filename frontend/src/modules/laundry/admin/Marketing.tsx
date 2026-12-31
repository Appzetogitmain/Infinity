import { useState } from 'react'
import { EyeOff, IndianRupee, Pencil, Repeat, ShieldCheck, Star, XCircle } from 'lucide-react'
import { z } from 'zod'
import { couponSchema, saveCouponSchema, type CouponDto } from '@shared/contracts/laundry/partner'
import { adminReviewSchema, adminSubscriptionSchema, type AdminSubscription } from '@shared/contracts/laundry/admin'
import { ExportMenu } from '../../../admin/board/lists'
import { inForm, rupees, toBps, toPaise, words } from '../../../admin/kit'
import { ActionError, AddButton, box, Cell, Field, IconButton, Pill, SearchBox, smallButton, StatCards, Switch, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dayOf, showDay, when } from './api'

/* ---------- Coupons of Infinity ---------- */

const couponsSchema = z.array(couponSchema)
const fetchCoupons = () => api('/coupons', couponsSchema)
export function CouponsPage() {
  const state = useLoad(fetchCoupons)
  const [editing, setEditing] = useState<CouponDto | 'new'>()
  const [today] = useState(() => dayOf(Date.now()))
  return (
    <div className="space-y-6">
      <Toolbar note="Infinity pays for these coupons, so shops earn the full price. Shops make their own in the Vendor app. The newest six are shown on the first page of Laundry."><AddButton label="Add a coupon" onClick={() => setEditing('new')} /></Toolbar>
      <LoadState {...state}>
        {(coupons) => (
          <TableCard columns={['SI', 'Code', 'Gives', 'From an order of', 'Days', 'Used', 'Status', 'Action']} isEmpty={!coupons.length} empty="No Data Found" emptyNote="No coupons yet">
            {coupons.map((one, i) => <tr key={one.id} className="hover:bg-slate-50/80"><Cell>{i + 1}</Cell><Cell className="font-semibold text-slate-900">{one.code}</Cell><Cell>{one.percentBps ? `${inForm(one.percentBps)}%${one.amountPaise ? `, up to ${rupees(one.amountPaise)}` : ''}` : rupees(one.amountPaise)}</Cell><Cell>{one.minimumPaise ? rupees(one.minimumPaise) : 'Any'}</Cell><Cell>{showDay(one.fromDay)} to {showDay(one.toDay)}</Cell><Cell>{one.used} of {one.maxUses}</Cell><Cell><Pill tone={one.isActive && one.toDay >= today ? 'green' : 'grey'}>{!one.isActive ? 'Off' : one.toDay < today ? 'Over' : one.fromDay > today ? 'Later' : 'Runs'}</Pill></Cell><Cell><IconButton icon={Pencil} label={`Change ${one.code}`} onClick={() => setEditing(one)} /></Cell></tr>)}
          </TableCard>
        )}
      </LoadState>
      {editing && <CouponWindow coupon={editing === 'new' ? undefined : editing} today={today} onClose={() => setEditing(undefined)} onSaved={(coupons) => { state.setData(coupons); setEditing(undefined) }} />}
    </div>
  )
}

function CouponWindow({ coupon, today, onClose, onSaved }: { coupon: CouponDto | undefined; today: string; onClose: () => void; onSaved: (coupons: CouponDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({ amount: inForm(coupon?.amountPaise ?? 0), code: coupon?.code ?? '', from: coupon?.fromDay ?? today, isActive: coupon?.isActive ?? true, minimum: inForm(coupon?.minimumPaise ?? 0), percent: inForm(coupon?.percentBps ?? 0), to: coupon?.toDay ?? today, uses: String(coupon?.maxUses ?? 100) })
  const set = (change: Partial<typeof values>) => setValues((now) => ({ ...now, ...change }))
  const save = () =>
    run(async () => {
      const checked = saveCouponSchema.safeParse({ amountPaise: toPaise(values.amount || '0'), code: values.code, fromDay: values.from, isActive: values.isActive, maxUses: Number(values.uses), minimumPaise: toPaise(values.minimum || '0'), percentBps: toBps(values.percent || '0'), toDay: values.to })
      if (!checked.success) throw new Error(checked.error.issues[0]?.message ?? 'Please check the fields.')
      onSaved(await api(`/coupons${coupon ? `/${coupon.id}` : ''}`, couponsSchema, { method: coupon ? 'PUT' : 'POST', body: checked.data }))
    })
  const number = (key: 'amount' | 'minimum' | 'percent' | 'uses', label: string, note = '') => <Field label={label} note={note}><input type="number" min={0} step={key === 'uses' ? 1 : 0.01} value={values[key]} onChange={(e) => set({ [key]: e.target.value })} className={box} /></Field>
  return (
    <Window title={coupon ? coupon.code : 'New coupon'} onClose={onClose} onSubmit={() => void save()} isBlocked={busy}>
      <Field label="Code" note="4 to 20 letters and numbers."><input value={values.code} maxLength={20} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className={box} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">{number('percent', 'Percent', '0: a fixed amount')}{number('amount', 'Amount (₹)', 'With a percentage: the most it gives. 0: no limit')}{number('minimum', 'From an order of (₹)', '0: any')}{number('uses', 'Uses in all', 'Each customer can use it once.')}
        <Field label="First day"><input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} className={box} /></Field><Field label="Last day"><input type="date" min={values.from} value={values.to} onChange={(e) => set({ to: e.target.value })} className={box} /></Field></div>
      <div className="flex items-center gap-3 font-medium text-slate-700"><Switch on={values.isActive} label="It can be used" onChange={(isActive) => set({ isActive })} /> It can be used</div>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Plans that customers bought ---------- */

const subscriptionsSchema = z.array(adminSubscriptionSchema)
const fetchSubscriptions = () => api('/subscriptions', subscriptionsSchema)
export function SubscribersPage() {
  const state = useLoad(fetchSubscriptions)
  const [search, setSearch] = useState('')
  const [ending, setEnding] = useState<AdminSubscription>()
  const query = search.trim().toLowerCase()
  const rows = (state.data ?? []).filter((one) => `${one.customer.name} ${one.customer.phone} ${one.shopName} ${one.name}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <StatCards stats={[{ label: 'Plans sold', value: state.data?.length, icon: Repeat }, { label: 'Active', value: state.data?.filter(({ status }) => status === 'active').length, icon: ShieldCheck, tone: 'green' }, { label: 'Cancelled', value: state.data?.filter(({ status }) => status === 'cancelled').length, icon: XCircle, tone: 'red' }, { label: 'Price of all', value: state.data && rupees(state.data.reduce((sum, one) => sum + one.totalPaise, 0)), icon: IndianRupee, tone: 'violet' }]} />
      <Toolbar note="Shops make their own plans in the Vendor app. Cancelling one gives back the share of the pickups that are left."><SearchBox label="Customer, shop or plan" value={search} onChange={setSearch} /><ExportMenu title="Laundry Subscribers" columns={['Customer', 'Phone', 'Shop', 'Plan', 'First day', 'Last day', 'Price', 'Status']} disabled={!rows.length} load={() => rows.map((one) => [one.customer.name, one.customer.phone, one.shopName, one.name, one.startDay, one.endDay, one.totalPaise / 100, words(one.status)])} /></Toolbar>
      <LoadState {...state}>
        {() => (
          <TableCard columns={['SI', 'Customer', 'Shop', 'Plan', 'Days', 'Price', 'Status', 'Action']} isEmpty={!rows.length} empty="No Data Found" emptyNote="No plans were bought yet" footer={pager}>
            {shown.map((one, i) => <tr key={one.id} className="hover:bg-slate-50/80"><Cell>{start + i + 1}</Cell><Cell className="font-semibold text-slate-900">{one.customer.name}<br /><span className="text-xs font-normal text-slate-500">{one.customer.phone}</span></Cell><Cell>{one.shopName}</Cell><Cell>{one.name}</Cell><Cell>{showDay(one.startDay)} to {showDay(one.endDay)}</Cell><Cell>{rupees(one.totalPaise)}</Cell><Cell><Pill tone={one.status === 'active' ? 'green' : 'grey'}>{words(one.status)}</Pill></Cell><Cell>{one.status === 'active' && <button type="button" className={smallButton} onClick={() => setEnding(one)}>Cancel</button>}</Cell></tr>)}
          </TableCard>
        )}
      </LoadState>
      {ending && <EndWindow plan={ending} onClose={() => setEnding(undefined)} onDone={(next) => { state.setData(next); setEnding(undefined) }} />}
    </div>
  )
}
function EndWindow({ plan, onClose, onDone }: { plan: AdminSubscription; onClose: () => void; onDone: (plans: AdminSubscription[]) => void }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const save = () => run(async () => onDone(await api(`/subscriptions/${plan.id}/cancel`, subscriptionsSchema, { method: 'POST', body: { reason: reason.trim() } })))
  return (
    <Window title={`Cancel ${plan.name}`} note={`${plan.customer.name}, ${plan.shopName}`} onClose={onClose} onSubmit={() => void save()} submit="Cancel the plan" isBlocked={busy || reason.trim().length < 3}>
      <p>Nothing used: all of the money goes to the customer&apos;s wallet. Otherwise the share of the pickups that are left. An order that is still open has to be finished first. A plan that was paid at the counter is given back by the shop.</p>
      <Field label="Reason"><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} /></Field><ActionError error={error} />
    </Window>
  )
}

/* ---------- Reviews ---------- */

const reviewsSchema = z.array(adminReviewSchema)
const fetchReviews = () => api('/reviews', reviewsSchema)
export function ReviewsPage() {
  const state = useLoad(fetchReviews)
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const seen = (state.data ?? []).filter(({ isHidden }) => !isHidden)
  const rows = (state.data ?? []).filter((one) => `${one.shopName} ${one.name} ${one.text}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <StatCards stats={[{ label: 'Reviews', value: state.data?.length, icon: Star }, { label: 'Average', value: seen.length ? (seen.reduce((sum, one) => sum + one.stars, 0) / seen.length).toFixed(1) : 'None yet', note: 'Without hidden ones', icon: Star, tone: 'amber' }, { label: '1 or 2 stars', value: seen.filter(({ stars }) => stars < 3).length, icon: XCircle, tone: 'red' }, { label: 'Hidden', value: state.data && state.data.length - seen.length, icon: EyeOff, tone: 'grey' }]} />
      <Toolbar note="Hide only what is offensive or shows private details, never a bad opinion. A hidden review does not count in the stars."><SearchBox label="Shop, customer or words" value={search} onChange={setSearch} /></Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {() => (
          <TableCard columns={['SI', 'Shop', 'Customer', 'Stars', 'Review', 'Date', 'Shown']} isEmpty={!rows.length} empty="No Data Found" emptyNote="No reviews yet" footer={pager}>
            {shown.map((one, i) => <tr key={one.id} className="hover:bg-slate-50/80"><Cell>{start + i + 1}</Cell><Cell className="font-semibold text-slate-900">{one.shopName}</Cell><Cell>{one.name}</Cell><Cell className="whitespace-nowrap"><Star className="mr-1 inline size-4 fill-amber-400 text-amber-400" />{one.stars}</Cell><Cell className="max-w-md">{one.text || '-'}{one.reply && <><br /><span className="text-xs text-slate-500">Shop: {one.reply}</span></>}</Cell><Cell className="whitespace-nowrap">{when(one.createdAt)}</Cell><Cell><Switch on={!one.isHidden} disabled={busy} label={`Show the review of ${one.name}`} onChange={(isShown) => void run(async () => state.setData(await api(`/reviews/${one.id}/hide`, reviewsSchema, { method: 'POST', body: { isHidden: !isShown } })))} /></Cell></tr>)}
          </TableCard>
        )}
      </LoadState>
    </div>
  )
}
