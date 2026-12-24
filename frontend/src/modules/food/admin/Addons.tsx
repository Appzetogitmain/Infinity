import { useState } from 'react'
import { Eye, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { adminAddonSchema, type AdminAddonDto } from '@shared/contracts/food/menu-admin'
import {
  ActionError, AddButton, box, Cell, Field, IconButton, Pill, PillTabs, rowButton, SearchBox, TableCard, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { fetchAddons, fetchRestaurants, has, type Choice } from './menuData'
import { Approval, Detail, ListLimit, RejectWindow, RestaurantField, Tick } from './menuParts'
import { api, dateTime, inForm, rupees, toPaise } from './parts'

const fetchPage = async () => {
  const [addons, restaurants] = await Promise.all([fetchAddons(), fetchRestaurants()])
  return { addons, restaurants }
}
const isWaiting = (addon: AdminAddonDto) => addon.approvalStatus === 'pending' || addon.pendingEdit !== null
const tabs = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
] as const
type Tab = (typeof tabs)[number]['value']

export function AddonsPage() {
  const state = useLoad(fetchPage)
  return <LoadState {...state}>{(page) => <AddonList {...page} reload={state.reload} />}</LoadState>
}

function AddonList({ addons, restaurants, reload }: { addons: AdminAddonDto[]; restaurants: Choice[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [viewed, setViewed] = useState<AdminAddonDto>()
  const [rejected, setRejected] = useState<AdminAddonDto>()
  /** The add-on in the form. "new" is an empty form. */
  const [open, setOpen] = useState<AdminAddonDto | 'new'>()

  const found = addons.filter(
    (addon) => (tab === 'all' || (tab === 'pending' ? isWaiting(addon) : addon.approvalStatus === tab)) && has(query, addon.name, addon.restaurantName)
  )
  const { shown, start, pager } = usePager(found)
  const decide = async (id: string, body: Decision) => {
    await api(`/addons/${id}/decision`, adminAddonSchema, { method: 'POST', body })
    await reload()
  }
  const remove = (addon: AdminAddonDto) => {
    if (!window.confirm(`Delete the add-on "${addon.name}"? This action cannot be undone.`)) return
    void run(async () => {
      await api(`/addons/${addon.id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }

  return (
    <div className="space-y-6">
      <Toolbar note="Manage add-ons submitted by restaurants, or add one for a restaurant yourself.">
        <PillTabs value={tab} onChange={setTab} tabs={tabs.map((one) => (one.value === 'pending' ? { ...one, count: addons.filter(isWaiting).length } : one))} />
        <SearchBox label="Search add-ons or restaurant" value={query} onChange={setQuery} />
        <AddButton label="Add add-on" onClick={() => setOpen('new')} />
      </Toolbar>
      <ListLimit count={addons.length} />
      <ActionError error={error} />
      <TableCard
        columns={['SL', 'Name', 'Restaurant', 'Price', 'Status', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty="No Data Found"
        emptyNote="No add-ons match your search"
        footer={pager}
      >
        {shown.map((addon, index) => (
          <tr key={addon.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <p className="font-medium text-slate-900">{addon.name}</p>
              {!addon.isAvailable && <p className="text-xs text-slate-500">Not available</p>}
              {addon.pendingEdit && <Change addon={addon} />}
            </Cell>
            <Cell>{addon.restaurantName}</Cell>
            <Cell className="font-medium">{rupees(addon.pricePaise)}</Cell>
            <Cell>
              <Approval value={addon.approvalStatus} />
              {addon.rejectionReason && <p className="mt-1 max-w-52 text-xs text-rose-600">{addon.rejectionReason}</p>}
            </Cell>
            <Cell>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {isWaiting(addon) && (
                  <>
                    <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={() => void run(() => decide(addon.id, { decision: 'approve' }))}>
                      {addon.pendingEdit ? 'Approve changes' : 'Approve'}
                    </button>
                    <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={() => setRejected(addon)}>
                      Reject
                    </button>
                  </>
                )}
                <IconButton icon={Eye} label={`View ${addon.name}`} onClick={() => setViewed(addon)} />
                <IconButton icon={Pencil} label={`Edit ${addon.name}`} onClick={() => setOpen(addon)} />
                <IconButton icon={Trash2} tone="red" label={`Delete ${addon.name}`} disabled={busy} onClick={() => remove(addon)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {viewed && (
        <Window title="Add-on Details" onClose={() => setViewed(undefined)}>
          <p className="text-lg font-semibold text-slate-900">{viewed.name}</p>
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <Detail label="Restaurant">{viewed.restaurantName}</Detail>
            <Detail label="Price">{rupees(viewed.pricePaise)}</Detail>
            <Detail label="Available">{viewed.isAvailable ? 'Yes' : 'No'}</Detail>
            <Detail label="Status">
              <Approval value={viewed.approvalStatus} />
            </Detail>
            <Detail label="Added">{dateTime(viewed.createdAt)}</Detail>
            <Detail label="Last change">{dateTime(viewed.updatedAt)}</Detail>
          </div>
          {viewed.pendingEdit && <Change addon={viewed} />}
        </Window>
      )}
      {rejected && (
        <RejectWindow name={rejected.name} onClose={() => setRejected(undefined)} onReject={(reason) => decide(rejected.id, { decision: 'reject', reason })} />
      )}
      {open && <AddonWindow addon={open === 'new' ? undefined : open} restaurants={restaurants} onClose={() => setOpen(undefined)} onSaved={reload} />}
    </div>
  )
}

/** What the owner wants instead of the approved add-on. */
const Change = ({ addon }: { addon: AdminAddonDto }) =>
  addon.pendingEdit && (
    <p className="mt-1 text-xs text-slate-600">
      <Pill tone="amber">Change waiting</Pill>{' '}
      <s>
        {addon.name}, {rupees(addon.pricePaise)}
      </s>{' '}
      → {addon.pendingEdit.name}, {rupees(addon.pendingEdit.pricePaise)}
    </p>
  )

function AddonWindow({
  addon,
  restaurants,
  onClose,
  onSaved,
}: {
  addon?: AdminAddonDto
  restaurants: Choice[]
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState({
    restaurantId: addon?.restaurantId ?? '',
    name: addon?.name ?? '',
    price: addon ? inForm(addon.pricePaise) : '',
    isAvailable: addon?.isAvailable ?? true,
  })
  const set = (part: Partial<typeof form>) => setForm((now) => ({ ...now, ...part }))
  const isWaitingChange = Boolean(addon?.pendingEdit)
  const submit = async () => {
    const { price, ...rest } = form
    const saved = await run(async () => {
      await api(addon ? `/addons/${addon.id}` : '/addons', adminAddonSchema, { method: addon ? 'PUT' : 'POST', body: { ...rest, pricePaise: toPaise(price) } })
      await onSaved()
    })
    if (saved) onClose()
  }
  return (
    <Window
      title={addon ? 'Edit Add-on' : 'Add add-on'}
      note={addon ? undefined : 'An add-on you create goes live straight away; it needs no approval.'}
      submit={addon ? 'Save' : 'Create'}
      isBlocked={busy || isWaitingChange}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {isWaitingChange && <ActionError error="The restaurant's own change to this add-on is waiting. Approve or reject it first." />}
      <RestaurantField
        value={form.restaurantId}
        options={addon ? [{ id: addon.restaurantId, name: addon.restaurantName }] : restaurants}
        disabled={Boolean(addon)}
        onChange={(restaurantId) => set({ restaurantId })}
      />
      <Field label="Name">
        <input required maxLength={60} placeholder="e.g. Extra cheese" value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
      </Field>
      <Field label="Price (₹)">
        <input required type="number" min={0} max={100_000} step={0.01} value={form.price} onChange={(e) => set({ price: e.target.value })} className={box} />
      </Field>
      {addon && <Tick on={form.isAvailable} label="Available" onChange={(isAvailable) => set({ isAvailable })} />}
      {!addon && <p className="text-xs text-slate-500">Choose the dishes it goes with in Food Items.</p>}
      <ActionError error={error} />
    </Window>
  )
}
