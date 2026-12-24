import { useState } from 'react'
import { Star } from 'lucide-react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import { zoneAt, zoneSchema, type ZoneDto } from '@shared/contracts/food/zones'
import { Pill, Thumb, useAction, type Tone } from '../../../admin/look'
import { useLoad } from '../../../shell/useLoad'
import { api } from './parts'

/** What the restaurant pages share: loading, the changes, and the cells of their tables. */

const listSchema = z.array(ownedRestaurantSchema)
const zonesSchema = z.array(zoneSchema)
const fetchPage = async () => {
  const [restaurants, zones] = await Promise.all([api('/restaurants', listSchema), api('/zones', zonesSchema)])
  return { restaurants, zones }
}

/** A short number people can read out. The last part of the id is the part that differs. */
export const shortId = (id: string) => id.slice(-6).toUpperCase()
export const matches = (r: OwnedRestaurantDto, query: string) =>
  [r.name, r.ownerName, r.phone, r.city, shortId(r.id)].join(' ').toLowerCase().includes(query.trim().toLowerCase())
export const isOnline = (r: OwnedRestaurantDto) => r.status === 'approved' && r.isActive

/** The active zone a restaurant stands in. */
export const zoneOf = (zones: ZoneDto[], r: Pick<OwnedRestaurantDto, 'location'>) =>
  zoneAt(zones.filter((zone) => zone.isActive), r.location)

const tones: Record<OwnedRestaurantDto['status'], Tone> = { approved: 'green', pending: 'amber', rejected: 'red' }
const statusNames: Record<OwnedRestaurantDto['status'], string> = { approved: 'Approved', pending: 'In review', rejected: 'Rejected' }
export const RestaurantStatus = ({ status }: { status: OwnedRestaurantDto['status'] }) => <Pill tone={tones[status]}>{statusNames[status]}</Pill>

export const Stars = ({ rating, count }: { rating: number; count: number }) => (
  <span className="flex items-center gap-1 text-sm whitespace-nowrap">
    <Star className="size-3.5 fill-amber-400 text-amber-400" />
    <span className="font-semibold text-slate-900">{count ? rating.toFixed(1) : 'New'}</span>
    {count > 0 && <span className="text-xs text-slate-500">({count.toLocaleString('en-IN')})</span>}
  </span>
)

export const RestaurantInfo = ({ restaurant: r, onOpen }: { restaurant: OwnedRestaurantDto; onOpen?: () => void }) => (
  <div className="flex items-center gap-3">
    <Thumb src={r.logo || r.coverImage} name={r.name} />
    <div className="min-w-0">
      {onOpen ? (
        <button type="button" onClick={onOpen} className="text-left text-sm font-semibold text-slate-900 hover:text-blue-600">
          {r.name}
        </button>
      ) : (
        <p className="text-sm font-semibold text-slate-900">{r.name}</p>
      )}
      <p className="text-xs text-slate-500">ID #{shortId(r.id)}</p>
      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${r.priceIncludesGst ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        {r.priceIncludesGst ? 'GST inclusive' : 'GST exclusive'}
      </span>
    </div>
  </div>
)

export const OwnerInfo = ({ restaurant: r }: { restaurant: OwnedRestaurantDto }) => (
  <div>
    <p className="font-medium text-slate-900">{r.ownerName}</p>
    <p className="text-xs text-slate-500">{r.phone}</p>
  </div>
)

/* ---------- Loading and changes ---------- */

type Asked = 'view' | 'approve' | 'reject' | 'ban' | 'restore' | 'delete'

export function useRestaurants() {
  const state = useLoad(fetchPage)
  const action = useAction()
  /** The open window, and which restaurant it is about. */
  const [asked, setAsked] = useState<{ what: Asked; id: string }>()

  const change = (id: string, path: string, method: 'PATCH' | 'POST', body: object) =>
    action.run(async () => {
      await api(`/restaurants/${id}${path}`, ownedRestaurantSchema, { method, body })
      await state.reload()
    })
  return {
    state,
    action,
    asked,
    ask: (what: Asked, id: string) => setAsked({ what, id }),
    close: () => setAsked(undefined),
    patch: (id: string, body: { isActive?: boolean; commissionBps?: number }) => change(id, '', 'PATCH', body),
    decide: (id: string, body: Decision) => change(id, '/decision', 'POST', body),
    remove: (id: string) =>
      action.run(async () => {
        await api(`/restaurants/${id}`, z.null(), { method: 'DELETE' })
        await state.reload()
      }),
  }
}
