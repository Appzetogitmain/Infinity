import { useState } from 'react'
import { z } from 'zod'
import type { SaleDto } from '@shared/contracts/beauty'
import { adminDeliverySchema, type AdminDeliveryDto } from '@shared/contracts/beauty/admin'
import { rupees } from '../../../admin/kit'
import { ActionError, Cell, Pill, PillTabs, SearchBox, smallButton, StatCards, TableCard, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, saleTone, when } from './api'

const fetchDeliveries = () => api('/deliveries', z.array(adminDeliverySchema))
const ended: SaleDto['status'][] = ['completed', 'cancelled', 'expired']
const isWaiting = ({ status, delivery }: AdminDeliveryDto) => status === 'ready' && !delivery?.rider

/** Where the order is, in words for the admin. */
const stage = (one: AdminDeliveryDto) =>
  isWaiting(one) ? 'Looking for a captain'
    : one.status === 'completed' && !one.delivery?.rider ? 'Delivered by the salon'
      : ({
          awaiting_payment: 'Not paid yet', placed: 'Salon is packing', ready: 'Captain goes to the salon', reached_pickup: 'Captain is at the salon',
          picked_up: 'On the way', reached_drop: 'At the door', completed: 'Delivered', cancelled: 'Cancelled', expired: 'Not paid in time',
        } as Partial<Record<SaleDto['status'], string>>)[one.status] ?? one.status

type Tab = 'open' | 'waiting' | 'ended'

/** Products that captains bring to customers. The captains themselves are under Global > Captains. */
export function DeliveriesPage() {
  const state = useLoad(fetchDeliveries)
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<Tab>('open')
  const [search, setSearch] = useState('')
  const all = state.data ?? []
  const lists: Record<Tab, AdminDeliveryDto[]> = {
    open: all.filter(({ status }) => !ended.includes(status)), waiting: all.filter(isWaiting), ended: all.filter(({ status }) => ended.includes(status)),
  }
  const query = search.trim().toLowerCase()
  const rows = lists[tab].filter(({ number, salon, customer, delivery }) =>
    `${number} ${salon.name} ${customer.name} ${customer.phone} ${delivery?.rider?.name ?? ''}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const ask = (id: string) =>
    void run(async () => {
      await api(`/deliveries/${id}/ask-captains`, z.null(), { method: 'POST' })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <StatCards
            stats={[
              { label: 'Open deliveries', value: lists.open.length },
              { label: 'Looking for a captain', value: lists.waiting.length, tone: 'amber' },
              { label: 'With a captain', value: lists.open.filter(({ delivery }) => delivery?.rider).length, tone: 'blue' },
              { label: 'Delivered', value: lists.ended.filter(({ status }) => status === 'completed').length, note: 'Of the newest 300 orders', tone: 'green' },
            ]}
          />
          <Toolbar note="Captains near the salon are asked when the salon has packed the order. Their pay and cash go to the captain wallet when it is delivered.">
            <PillTabs
              value={tab} onChange={setTab}
              tabs={[{ value: 'open', label: 'Open', count: lists.open.length }, { value: 'waiting', label: 'No captain yet', count: lists.waiting.length }, { value: 'ended', label: 'Ended' }]}
            />
            <SearchBox label="Search by number, salon, customer or captain" value={search} onChange={setSearch} />
          </Toolbar>
          <ActionError error={error} />
          <TableCard
            columns={['Order', 'Ordered', 'Salon', 'Customer', 'Captain', 'Distance', 'Charge', 'Captain pay', 'Cash at the door', 'Stage', 'Action']}
            isEmpty={!rows.length} empty="No deliveries here" footer={pager}
          >
            {shown.map((one) => (
              <tr key={one.id}>
                <Cell className="font-semibold">#{one.number}</Cell>
                <Cell className="whitespace-nowrap">{when(one.createdAt)}</Cell>
                <Cell>{one.salon.name}<br /><span className="text-xs text-slate-500">{one.salon.phone}</span></Cell>
                <Cell>{one.customer.name || 'Customer'}<br /><span className="text-xs text-slate-500">{one.customer.phone}</span></Cell>
                <Cell>{one.delivery?.rider ? <>{one.delivery.rider.name}<br /><span className="text-xs text-slate-500">{one.delivery.rider.phone} {one.delivery.rider.vehicleNumber}</span></> : '—'}</Cell>
                <Cell>{one.delivery?.distanceKm} km</Cell>
                <Cell>{rupees(one.delivery?.feePaise ?? 0)}</Cell>
                <Cell>{rupees(one.riderPayPaise)}</Cell>
                <Cell>{one.payBy === 'salon' ? rupees(one.cashPaise) : 'Paid online'}</Cell>
                <Cell><Pill tone={saleTone(one.status)}>{stage(one)}</Pill></Cell>
                <Cell>{isWaiting(one) && <button type="button" disabled={busy} className={smallButton} onClick={() => ask(one.id)}>Ask captains again</button>}</Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}
