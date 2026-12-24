import { useEffect, useState } from 'react'
import { CheckCircle2, Eye, XCircle } from 'lucide-react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { foodSettingsSchema } from '@shared/contracts/food'
import { adminCategorySchema } from '@shared/contracts/food/categories'
import { adminAddonSchema, adminItemSchema, approvedAllSchema } from '@shared/contracts/food/menu-admin'
import {
  ActionError, button, Cell, control, IconButton, Pill, rowButton, SearchBox, TableCard, Thumb, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { toRequests, type Request } from './approvalRequests'
import { fetchWaitingAddons, fetchWaitingItems, has, restaurantsOf } from './menuData'
import { Detail, FoodMark, RejectWindow } from './menuParts'
import { api, dateTime, words } from './parts'

const categoriesSchema = z.array(adminCategorySchema)
async function fetchPage() {
  const [items, addons, categories, settings] = await Promise.all([
    fetchWaitingItems(),
    fetchWaitingAddons(),
    api('/categories', categoriesSchema),
    api('/settings', foodSettingsSchema),
  ])
  return { requests: toRequests(items, addons, new Map(categories.map(({ id, name }) => [id, name]))), packaging: settings.packaging }
}
type Packaging = Awaited<ReturnType<typeof fetchPage>>['packaging']

/** New dishes and add-ons, and changes to approved ones, that wait for an answer. */
export function FoodApprovalsPage() {
  const state = useLoad(fetchPage)
  const { reload } = state
  // Restaurants send new ones all day, so the list is read again while the page is open.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    const timer = setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [reload])
  return <LoadState {...state}>{(page) => <Requests {...page} reload={reload} />}</LoadState>
}

const noFilter = { query: '', restaurantId: '', category: '', kind: '', diet: '' }

function Requests({ requests, packaging, reload }: { requests: Request[]; packaging: Packaging; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [filter, setFilter] = useState(noFilter)
  const [viewed, setViewed] = useState<Request>()
  const [rejected, setRejected] = useState<Request>()
  const set = (part: Partial<typeof noFilter>) => setFilter((now) => ({ ...now, ...part }))

  const inShop = requests.filter((one) => !filter.restaurantId || one.restaurantId === filter.restaurantId)
  const categories = [...new Set(inShop.map((one) => one.category).filter(Boolean))].sort()
  const found = inShop.filter(
    (one) =>
      (!filter.category || one.category === filter.category) &&
      (!filter.kind || one.kind === filter.kind) &&
      (!filter.diet || (one.foodType !== null && (filter.diet === 'veg') === (one.foodType === 'veg'))) &&
      has(filter.query, one.name, one.category, one.restaurantName, one.kind)
  )
  const { shown, start, pager } = usePager(found, 50)
  const isFiltered = Object.values(filter).some(Boolean)
  const shop = inShop.find((one) => one.restaurantId === filter.restaurantId)

  const decide = async ({ kind, id }: Request, body: Decision) => {
    await (kind === 'dish'
      ? api(`/items/${id}/decision`, adminItemSchema, { method: 'POST', body })
      : api(`/addons/${id}/decision`, adminAddonSchema, { method: 'POST', body }))
    setViewed(undefined)
    await reload()
  }
  const approve = (request: Request) => void run(() => decide(request, { decision: 'approve' }))
  const approveAll = () => {
    if (!window.confirm(`Approve all ${inShop.length} pending items${shop ? ` from ${shop.restaurantName}` : ''}?`)) return
    void run(async () => {
      await api('/approvals/approve-all', approvedAllSchema, { method: 'POST', body: filter.restaurantId ? { restaurantId: filter.restaurantId } : {} })
      await reload()
    })
  }
  const select = (label: string, key: keyof typeof noFilter, first: string, options: [value: string, label: string][]) => (
    <select
      aria-label={label}
      value={filter[key]}
      // A category of another restaurant would hide everything.
      onChange={(e) => set({ [key]: e.target.value, ...(key === 'restaurantId' ? { category: '' } : {}) })}
      className={`${control} max-w-56`}
    >
      <option value="">{first}</option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  )

  return (
    <div className="space-y-6">
      <Toolbar
        note={
          <span className="flex items-center gap-2 text-base font-semibold text-slate-900">
            Pending Food &amp; Add-on Approvals <Pill tone="amber">{requests.length}</Pill>
          </span>
        }
      >
        <SearchBox label="Search by name, category or restaurant" value={filter.query} onChange={(query) => set({ query })} />
        {select('Filter by restaurant', 'restaurantId', `All restaurants (${requests.length})`, restaurantsOf(requests).map(({ id, name }) => [id, `${name} (${requests.filter((one) => one.restaurantId === id).length})`]))}
        {select('Filter by category', 'category', 'All categories', categories.map((name) => [name, name]))}
        {select('Filter by type', 'kind', 'Dishes and add-ons', [['dish', 'Dishes only'], ['add-on', 'Add-ons only']])}
        {select('Filter by veg or non-veg', 'diet', 'Veg and non-veg', [['veg', 'Veg only'], ['other', 'Non-veg and egg only']])}
        {isFiltered && (
          <button type="button" className="text-sm font-medium text-blue-600 hover:underline" onClick={() => setFilter(noFilter)}>
            Clear filters
          </button>
        )}
        {inShop.length > 0 && (
          <button type="button" disabled={busy} onClick={approveAll} className={`${button} bg-emerald-600 hover:bg-emerald-700`}>
            <CheckCircle2 className="size-4" /> {shop ? `Approve all from ${shop.restaurantName}` : 'Bulk Approve All'}
          </button>
        )}
      </Toolbar>
      <ActionError error={error} />
      <TableCard
        columns={['S.No', 'Restaurant', 'Category', 'Item Name', 'Type', 'Status', 'Price', 'Packaging', 'Requested Date', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty={isFiltered ? 'Nothing matches these filters.' : 'Nothing is waiting for approval.'}
        footer={pager}
      >
        {shown.map((one, index) => (
          <tr key={one.id} className="align-top hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell className="font-semibold">{one.restaurantName}</Cell>
            <Cell>{one.category || '—'}</Cell>
            <Cell>
              <p className="font-semibold text-slate-900">{one.name}</p>
              {one.changes && <Changes request={one} />}
            </Cell>
            <Cell>
              <Pill tone={one.kind === 'dish' ? 'blue' : 'violet'}>{words(one.kind)}</Pill>
            </Cell>
            <Cell>
              <Pill tone="amber">Pending</Pill>
            </Cell>
            <Cell className="font-semibold">{one.price}</Cell>
            <Cell className="whitespace-nowrap">{one.kind === 'dish' ? one.packaging || 'No charge' : '—'}</Cell>
            <Cell className="whitespace-nowrap">{dateTime(one.at)}</Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Eye} label={`View ${one.name}`} onClick={() => setViewed(one)} />
                <IconButton icon={CheckCircle2} label={`${one.changes ? 'Approve changes to' : 'Approve'} ${one.name}`} disabled={busy} onClick={() => approve(one)} />
                <IconButton icon={XCircle} tone="red" label={`Reject ${one.name}`} disabled={busy} onClick={() => setRejected(one)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {viewed && (
        <RequestWindow
          request={viewed}
          packaging={packaging}
          error={error}
          busy={busy}
          onApprove={() => approve(viewed)}
          onReject={() => {
            setRejected(viewed)
            setViewed(undefined)
          }}
          onClose={() => setViewed(undefined)}
        />
      )}
      {rejected && <RejectWindow name={rejected.name} onClose={() => setRejected(undefined)} onReject={(reason) => decide(rejected, { decision: 'reject', reason })} />}
    </div>
  )
}

/** What the owner changed, next to what customers see now. */
const Changes = ({ request }: { request: Request }) => (
  <div className="mt-1 max-w-md space-y-1 text-xs font-normal">
    <Pill tone="violet">Edited {request.kind}</Pill>
    {request.changes?.map(({ label, before, after }) => (
      <p key={label} className="break-words">
        <b>{label}:</b> <s className="text-slate-500">{before || 'none'}</s> → {after || 'none'}
      </p>
    ))}
  </div>
)

const billedNote = ({ isEnabled, mode }: Packaging) => {
  if (!isEnabled) return 'Not billed right now: packaging charges are switched off in Delivery & Platform Fees.'
  return mode === 'restaurant'
    ? 'Billed to customers: Delivery & Platform Fees has packaging set per restaurant.'
    : 'Not billed right now: Delivery & Platform Fees uses one platform packaging charge instead.'
}

function RequestWindow({
  request,
  packaging,
  error,
  busy,
  onApprove,
  onReject,
  onClose,
}: {
  request: Request
  packaging: Packaging
  error?: string
  busy: boolean
  onApprove: () => void
  onReject: () => void
  onClose: () => void
}) {
  return (
    <Window wide title={request.kind === 'dish' ? 'Food Item Details' : 'Add-on Details'} note="Review the submitted details before approval." onClose={onClose}>
      {request.changes && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
          <p className="text-xs text-slate-600">The current version stays live and keeps selling until you approve these changes.</p>
          <Changes request={request} />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Detail label="Restaurant">{request.restaurantName}</Detail>
        <Detail label="Item name">
          {request.foodType && <FoodMark type={request.foodType} />} {request.name}
        </Detail>
        <Detail label="Price">{request.price}</Detail>
        <Detail label="Requested on">{dateTime(request.at)}</Detail>
        {request.kind === 'dish' && (
          <>
            <Detail label="Category">{request.category}</Detail>
            <Detail label="Food type">{request.diet}</Detail>
            <Detail label="Packaging charge">
              {request.packaging || 'No packaging charge on this dish'}
              {request.packaging && <p className="text-xs text-slate-500">{billedNote(packaging)}</p>}
            </Detail>
            <Detail label="Served">{request.served}</Detail>
          </>
        )}
      </div>
      {request.description && <Detail label="Description">{request.description}</Detail>}
      {request.image && <Thumb src={request.image} name={request.name} className="size-48" />}
      <ActionError error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={onReject}>
          Reject
        </button>
        <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={onApprove}>
          {request.changes ? 'Approve changes' : 'Approve'}
        </button>
      </div>
    </Window>
  )
}
