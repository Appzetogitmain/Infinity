import { useState } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import { Switch } from '@shared/web-ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, control, DataTable, dateTime, Decide, inForm, smallButton, toBps, Two, useAction } from './parts'

const listSchema = z.array(ownedRestaurantSchema)
const fetchAll = () => api('/restaurants', listSchema)

const searchText = (r: OwnedRestaurantDto) => [r.name, r.ownerName, r.phone, r.city].join(' ')
const name = (r: OwnedRestaurantDto) => <Two top={r.name} bottom={`${r.addressLine}, ${r.city} ${r.pincode}`} />
const owner = (r: OwnedRestaurantDto) => <Two top={r.ownerName} bottom={r.phone} />

function useRestaurants() {
  const state = useLoad(fetchAll)
  const action = useAction()
  const patch = (id: string, body: object) =>
    action.run(async () => {
      await api(`/restaurants/${id}`, ownedRestaurantSchema, { method: 'PATCH', body })
      await state.reload()
    })
  const decide = (id: string, body: Decision) =>
    action.run(async () => {
      await api(`/restaurants/${id}/decision`, ownedRestaurantSchema, { method: 'POST', body })
      await state.reload()
    })
  return { state, action, patch, decide }
}

export function RestaurantsPage() {
  const { state, action, patch } = useRestaurants()
  return (
    <LoadState {...state}>
      {(all) => (
        <>
          <ActionError error={action.error} />
          <DataTable
            columns={['Restaurant', 'Owner', 'FSSAI', 'Open now', 'Status', 'Active']}
            rows={all.map((r) => ({
              key: r.id,
              search: searchText(r),
              cells: [
                name(r),
                owner(r),
                r.fssaiNumber,
                r.isOpen ? 'Open' : <span title={r.closedReason}>Closed</span>,
                <Badge value={r.status} />,
                <Switch
                  label={`${r.name} is active`}
                  checked={r.isActive}
                  disabled={action.busy}
                  onChange={(isActive) => void patch(r.id, { isActive })}
                />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

export function RestaurantRequestsPage() {
  const { state, action, decide } = useRestaurants()
  const [status, setStatus] = useState<'pending' | 'rejected'>('pending')
  return (
    <LoadState {...state}>
      {(all) => (
        <>
          <ActionError error={action.error} />
          <DataTable
            columns={['Restaurant', 'Owner', 'FSSAI', 'GST', 'Requested', 'Status', 'Action']}
            tools={(['pending', 'rejected'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === status}
                className={`${smallButton} ${value === status ? 'bg-neutral-900 text-white hover:bg-neutral-900' : ''}`}
                onClick={() => setStatus(value)}
              >
                {value === 'pending' ? 'Pending' : 'Rejected'}
              </button>
            ))}
            rows={all
              .filter((r) => r.status === status)
              .map((r) => ({
                key: r.id,
                search: searchText(r),
                cells: [
                  name(r),
                  owner(r),
                  r.fssaiNumber,
                  r.gstNumber || '—',
                  dateTime(r.createdAt),
                  <Two top={<Badge value={r.status} />} bottom={r.rejectionReason} />,
                  <Decide busy={action.busy} onDecide={(answer) => void decide(r.id, answer)} />,
                ],
              }))}
          />
        </>
      )}
    </LoadState>
  )
}

export function CommissionPage() {
  const { state, action, patch } = useRestaurants()
  return (
    <LoadState {...state}>
      {(all) => (
        <>
          <p className="text-sm text-neutral-500">
            Charged on the food without GST. A change applies to new orders only.
          </p>
          <ActionError error={action.error} />
          <DataTable
            columns={['Restaurant', 'Owner', 'Commission (%)']}
            rows={all
              .filter((r) => r.status === 'approved')
              .map((r) => ({
                key: r.id,
                search: searchText(r),
                cells: [
                  name(r),
                  owner(r),
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const value = new FormData(e.currentTarget).get('percent') as string
                      void patch(r.id, { commissionBps: toBps(value) })
                    }}
                  >
                    <input
                      name="percent"
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      required
                      aria-label={`Commission of ${r.name}`}
                      defaultValue={inForm(r.commissionBps)}
                      className={`${control} h-8 w-24`}
                    />
                    <button type="submit" disabled={action.busy} className={smallButton}>
                      Save
                    </button>
                  </form>,
                ],
              }))}
          />
        </>
      )}
    </LoadState>
  )
}
