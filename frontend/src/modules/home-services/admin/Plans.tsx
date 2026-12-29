import { useState } from 'react'
import { Pencil } from 'lucide-react'
import {
  hsPacksSchema, hsPlanBuyersSchema, hsPlansSchema, hsServicesSchema, hsVouchersSchema, type HsPack, type HsPackInput, type HsPlan, type HsPlanInput, type HsService, type HsVoucherInput,
} from '@shared/contracts/home-services'
import type { z } from 'zod'
import {
  ActionError, AddButton, box, Cell, Field, IconButton, SearchBox, Switch, TableCard, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, save, when } from './api'

/** The list, its open form and saving, which every page here needs. */
function useForm<T extends object>(path: string, reload: () => Promise<unknown>) {
  const action = useAction()
  const [open, setOpen] = useState<{ id?: string; form: T }>()
  const change = (patch: Partial<T>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: T, id?: string) =>
    action.run(async () => {
      await save(path, form, id)
      await reload()
      setOpen(undefined)
    })
  return { ...action, change, open, setOpen, store }
}
const Edit = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <div className="flex justify-end"><IconButton icon={Pencil} label={`Edit ${name}`} onClick={onClick} /></div>
)
const actions = { label: 'Actions', className: 'text-right' }
const Money = ({ label, paise, onChange, note }: { label: string; paise: number; onChange: (paise: number) => void; note?: string }) => (
  <Field label={label} note={note}>
    <input className={box} type="number" min={0} step="0.01" value={paise / 100} onChange={(e) => onChange(Math.round(Number(e.target.value) * 100))} />
  </Field>
)
const Count = ({ label, value, onChange, note, min = 0 }: { label: string; value: number; onChange: (value: number) => void; note?: string; min?: number }) => (
  <Field label={label} note={note}>
    <input className={box} type="number" min={min} value={value} onChange={(e) => onChange(Math.round(Number(e.target.value)))} />
  </Field>
)

/* ---------- Plans of customers ---------- */

const fetchPlans = async () => {
  const [plans, services, buyers] = await Promise.all([api('/plans', hsPlansSchema), api('/services', hsServicesSchema), api('/plan-buyers', hsPlanBuyersSchema)])
  return { buyers, plans, services: services.filter((s) => s.isActive) }
}
export function PlansPage() {
  const state = useLoad(fetchPlans)
  return <LoadState {...state}>{(data) => <Plans {...data} reload={state.reload} />}</LoadState>
}
const emptyPlan: HsPlanInput = { name: '', tagline: '', description: '', pricePaise: 49900, days: 30, freeServiceIds: [], usesEach: 1, freeVisits: true, isActive: true, sortOrder: 0 }

function Plans({ plans, services, buyers, reload }: { plans: HsPlan[]; services: HsService[]; buyers: z.infer<typeof hsPlanBuyersSchema>; reload: () => Promise<unknown> }) {
  const { open, setOpen, change, store, busy, error } = useForm<HsPlanInput>('/plans', reload)
  const [query, setQuery] = useState('')
  const { shown, pager } = usePager(buyers)
  const form = open?.form
  const chosen = new Set(form?.freeServiceIds)
  const wanted = query.trim().toLowerCase()
  return (
    <div className="space-y-6">
      <Toolbar note="A membership: the customer pays once from their Infinity balance, and books the services in it free while it runs. The professional is still paid in full, by us.">
        <AddButton label="Add plan" onClick={() => setOpen({ form: emptyPlan })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Plan', 'Price', 'Runs', 'Free services', 'Bought', 'Active', actions]} isEmpty={!plans.length} empty="No plans yet">
        {plans.map(({ id, services: names, buyers: count, ...p }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell className="font-medium text-slate-900">{p.name}<p className="text-xs font-normal text-slate-500">{p.tagline}</p></Cell>
            <Cell>{rupees(p.pricePaise)}</Cell>
            <Cell>{p.days} days</Cell>
            <Cell>{[...names.map((n) => `${n} × ${p.usesEach}`), p.freeVisits && 'No visit fee'].filter(Boolean).join(', ') || '—'}</Cell>
            <Cell>{count}</Cell>
            <Cell><Switch on={p.isActive} label={`${p.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...p, isActive }, id)} /></Cell>
            <Cell><Edit name={p.name} onClick={() => setOpen({ id, form: p })} /></Cell>
          </tr>
        ))}
      </TableCard>
      <h2 className="text-lg font-semibold text-slate-900">Who bought a plan</h2>
      <TableCard columns={['Bought', 'Customer', 'Plan', 'Paid', 'Runs until']} isEmpty={!buyers.length} empty="Nobody yet" footer={pager}>
        {shown.map((b) => (
          <tr key={b.id}>
            <Cell className="whitespace-nowrap">{when(b.createdAt)}</Cell>
            <Cell>{b.customer || '—'}<p className="text-xs text-slate-500">{b.phone}</p></Cell>
            <Cell>{b.name}</Cell>
            <Cell>{rupees(b.paidPaise)}</Cell>
            <Cell>{when(b.endsAt)}</Cell>
          </tr>
        ))}
      </TableCard>
      {open && form && (
        <Window title={open.id ? 'Edit plan' : 'Add plan'} note={open.id ? 'Customers who already have it keep what they bought.' : undefined} onClose={() => setOpen(undefined)} onSubmit={() => void store(form, open.id)} isBlocked={busy} wide>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input className={box} required maxLength={80} value={form.name} onChange={(e) => change({ name: e.target.value })} /></Field>
            <Field label="Short line under the name"><input className={box} maxLength={120} value={form.tagline} onChange={(e) => change({ tagline: e.target.value })} /></Field>
            <Money label="Price (₹)" paise={form.pricePaise} onChange={(pricePaise) => change({ pricePaise })} />
            <Count label="Runs (days)" min={1} value={form.days} onChange={(days) => change({ days })} />
            <Count label="Each free service, how often" min={1} value={form.usesEach} onChange={(usesEach) => change({ usesEach })} />
            <Count label="Order" note="A smaller number comes first." value={form.sortOrder} onChange={(sortOrder) => change({ sortOrder })} />
          </div>
          <Field label="Description"><textarea className={box} rows={3} maxLength={1000} value={form.description} onChange={(e) => change({ description: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.freeVisits} onChange={(e) => change({ freeVisits: e.target.checked })} /> No visit fee</label>
          <fieldset>
            <legend className="mb-2 font-medium text-slate-700">Free services ({chosen.size})</legend>
            <SearchBox label="Search services" value={query} onChange={setQuery} />
            <div className="mt-2 grid max-h-64 gap-2 overflow-y-auto text-sm sm:grid-cols-2">
              {services.filter((s) => (wanted ? s.name.toLowerCase().includes(wanted) : chosen.has(s.id))).map((s) => (
                <label key={s.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={chosen.has(s.id)} onChange={(e) => change({ freeServiceIds: e.target.checked ? [...form.freeServiceIds, s.id] : form.freeServiceIds.filter((x) => x !== s.id) })} />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/* ---------- Vouchers ---------- */

const fetchVouchers = () => api('/vouchers', hsVouchersSchema)
export function VouchersPage() {
  const state = useLoad(fetchVouchers)
  return <LoadState {...state}>{(vouchers) => <Vouchers vouchers={vouchers} reload={state.reload} />}</LoadState>
}
const emptyVoucher: HsVoucherInput = { code: '', amountPaise: 10000, uses: 1, isActive: true, expiresAt: null }

function Vouchers({ vouchers, reload }: { vouchers: z.infer<typeof hsVouchersSchema>; reload: () => Promise<unknown> }) {
  const { open, setOpen, change, store, busy, error } = useForm<HsVoucherInput>('/vouchers', reload)
  const form = open?.form
  return (
    <div className="space-y-6">
      <Toolbar note="A code that puts money in the customer's Infinity balance, which can pay for any Infinity order. Each customer can use it once.">
        <AddButton label="Add voucher" onClick={() => setOpen({ form: emptyVoucher })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Code', 'Gives', 'Used', 'Until', 'Active', actions]} isEmpty={!vouchers.length} empty="No vouchers yet">
        {vouchers.map(({ id, used, ...v }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell className="font-semibold text-slate-900">{v.code}</Cell>
            <Cell>{rupees(v.amountPaise)}</Cell>
            <Cell>{used} of {v.uses}</Cell>
            <Cell>{v.expiresAt ? when(v.expiresAt) : '—'}</Cell>
            <Cell><Switch on={v.isActive} label={`${v.code} is active`} disabled={busy} onChange={(isActive) => void store({ ...v, isActive }, id)} /></Cell>
            <Cell><Edit name={v.code} onClick={() => setOpen({ id, form: v })} /></Cell>
          </tr>
        ))}
      </TableCard>
      {open && form && (
        <Window title={open.id ? 'Edit voucher' : 'Add voucher'} onClose={() => setOpen(undefined)} onSubmit={() => void store(form, open.id)} isBlocked={busy}>
          <Field label="Code"><input className={box} required maxLength={20} value={form.code} onChange={(e) => change({ code: e.target.value.toUpperCase() })} /></Field>
          <Money label="Gives (₹)" paise={form.amountPaise} onChange={(amountPaise) => change({ amountPaise })} />
          <Count label="How many customers can use it" min={1} value={form.uses} onChange={(uses) => change({ uses })} note={`It can cost up to ${rupees(form.amountPaise * form.uses)}.`} />
          <Field label="Valid until" note="Leave empty for no end.">
            <input className={box} type="date" value={form.expiresAt?.slice(0, 10) ?? ''} onChange={(e) => change({ expiresAt: e.target.value ? `${e.target.value}T18:29:00.000Z` : null })} />
          </Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/* ---------- What professionals can buy ---------- */

const fetchPacks = () => api('/packs', hsPacksSchema)
/** Credits and subscriptions are two pages of the same list. */
export function packsPage(kind: HsPack['kind']) {
  return function PacksPage() {
    const state = useLoad(fetchPacks)
    return <LoadState {...state}>{(packs) => <Packs kind={kind} packs={packs.filter((p) => p.kind === kind)} reload={state.reload} />}</LoadState>
  }
}

function Packs({ kind, packs, reload }: { kind: HsPack['kind']; packs: HsPack[]; reload: () => Promise<unknown> }) {
  const { open, setOpen, change, store, busy, error } = useForm<HsPackInput>('/packs', reload)
  const isCredits = kind === 'credits'
  const form = open?.form
  const empty: HsPackInput = { kind, name: '', description: '', pricePaise: 0, credits: isCredits ? 10 : 0, days: isCredits ? 0 : 30, isActive: true, sortOrder: 0 }
  return (
    <div className="space-y-6">
      <Toolbar
        note={
          isCredits
            ? 'Professionals buy these from their balance. Each accepted job takes the credits set under Settings; 0 there switches credits off.'
            : 'While a subscription runs, a professional takes jobs without credits. Bought from their balance.'
        }
      >
        <AddButton label={isCredits ? 'Add credit package' : 'Add subscription'} onClick={() => setOpen({ form: empty })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Name', 'Gives', 'Price', 'Active', actions]} isEmpty={!packs.length} empty="Nothing yet">
        {packs.map(({ id, ...p }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell className="font-medium text-slate-900">{p.name}<p className="text-xs font-normal text-slate-500">{p.description}</p></Cell>
            <Cell>{isCredits ? `${p.credits} credits` : `${p.days} days`}</Cell>
            <Cell>{rupees(p.pricePaise)}</Cell>
            <Cell><Switch on={p.isActive} label={`${p.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...p, isActive }, id)} /></Cell>
            <Cell><Edit name={p.name} onClick={() => setOpen({ id, form: p })} /></Cell>
          </tr>
        ))}
      </TableCard>
      {open && form && (
        <Window title={open.id ? 'Edit' : 'Add'} onClose={() => setOpen(undefined)} onSubmit={() => void store(form, open.id)} isBlocked={busy}>
          <Field label="Name"><input className={box} required maxLength={80} value={form.name} onChange={(e) => change({ name: e.target.value })} /></Field>
          <Money label="Price (₹)" paise={form.pricePaise} onChange={(pricePaise) => change({ pricePaise })} />
          {isCredits ? <Count label="Credits" min={1} value={form.credits} onChange={(credits) => change({ credits })} /> : <Count label="Runs (days)" min={1} value={form.days} onChange={(days) => change({ days })} />}
          <Field label="Description"><textarea className={box} rows={2} maxLength={500} value={form.description} onChange={(e) => change({ description: e.target.value })} /></Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
