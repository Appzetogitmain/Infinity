import { useCallback, useEffect, useState } from 'react'
import { customerDetailSchema, customersSchema } from '@shared/contracts/customers'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { ActionError, button, Cell, Pill, PillTabs, SearchBox, smallButton, TableCard, useAction, Window } from '../look'
import { moduleNames } from '../menu'
import { AdminPage } from '../ui'

const PAGE = 50
const statusTabs = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'blocked', label: 'Blocked' },
] as const
type Status = (typeof statusTabs)[number]['value']

const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })
const moduleName = (id: string) => moduleNames[id] ?? id

const AccountPill = ({ isActive }: { isActive: boolean }) => <Pill tone={isActive ? 'green' : 'red'}>{isActive ? 'Active' : 'Blocked'}</Pill>

/** Every customer of the platform. One account orders from every module. */
export function Customers({ onlyBlocked = false }: { onlyBlocked?: boolean }) {
  const [status, setStatus] = useState<Status>(onlyBlocked ? 'blocked' : '')
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string>()

  // The server searches, so it is asked once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim())
      setPage(0)
    }, 350)
    return () => clearTimeout(timer)
  }, [typed])

  const fetchPage = useCallback(() => {
    const query = new URLSearchParams({ offset: String(page * PAGE), limit: String(PAGE), ...(status && { status }), ...(search && { search }) })
    return adminSession.request(`/customers?${query}`, customersSchema)
  }, [page, status, search])
  const state = useLoad(fetchPage)
  const close = useCallback(() => setOpen(undefined), [])

  return (
    <AdminPage eyebrow="Global" title={onlyBlocked ? 'Blocked Customers' : 'Customers'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!onlyBlocked && (
          <PillTabs
            value={status}
            onChange={(next) => {
              setStatus(next)
              setPage(0)
            }}
            tabs={[...statusTabs]}
          />
        )}
        <SearchBox label="Search name, phone or email" value={typed} onChange={(value) => setTyped(value.slice(0, 80))} />
      </div>
      <LoadState {...state}>
        {({ rows, total }) => (
          <TableCard
            columns={['Name', 'Contact', 'Orders', 'Joined', 'Status', { label: 'Action', className: 'text-right' }]}
            isEmpty={!rows.length}
            empty={onlyBlocked ? 'No blocked customers' : 'No customers found'}
            footer={
              total > PAGE && (
                <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
                  <span>
                    {page * PAGE + 1} to {Math.min((page + 1) * PAGE, total)} of {total.toLocaleString('en-IN')}
                  </span>
                  <div className="flex gap-2">
                    <button type="button" className={smallButton} disabled={page === 0} onClick={() => setPage(page - 1)}>
                      Previous
                    </button>
                    <button type="button" className={smallButton} disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>
                      Next
                    </button>
                  </div>
                </div>
              )
            }
          >
            {rows.map((customer) => (
              <tr key={customer.id}>
                <Cell className="font-semibold text-slate-900">{customer.name || 'No name yet'}</Cell>
                <Cell>
                  <p>{customer.phone}</p>
                  {customer.email && <p className="text-xs text-slate-500">{customer.email}</p>}
                </Cell>
                <Cell>{customer.orders.toLocaleString('en-IN')}</Cell>
                <Cell>{dateTime(customer.createdAt)}</Cell>
                <Cell>
                  <AccountPill isActive={customer.isActive} />
                </Cell>
                <Cell className="text-right">
                  <button type="button" className={smallButton} onClick={() => setOpen(customer.id)}>
                    View
                  </button>
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {open && <CustomerWindow id={open} onClose={close} onChanged={state.reload} />}
    </AdminPage>
  )
}

function CustomerWindow({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const fetchCustomer = useCallback(() => adminSession.request(`/customers/${id}`, customerDetailSchema), [id])
  const state = useLoad(fetchCustomer)
  const { run, busy, error } = useAction()
  const [isAsking, setAsking] = useState(false)

  const setActive = (isActive: boolean) =>
    run(async () => {
      state.setData(await adminSession.request(`/customers/${id}/active`, customerDetailSchema, { method: 'PUT', body: { isActive } }))
      setAsking(false)
      await onChanged()
    })

  return (
    <Window title="Customer" wide onClose={onClose}>
      <LoadState {...state}>
        {(customer) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">{customer.name || 'No name yet'}</h3>
                  <AccountPill isActive={customer.isActive} />
                </div>
                <p className="text-slate-600">
                  {customer.phone}
                  {customer.email && ` · ${customer.email}`}
                </p>
                <p className="text-slate-600">Joined {dateTime(customer.createdAt)}</p>
              </div>
              {!customer.isActive ? (
                <button type="button" disabled={busy} className={button} onClick={() => void setActive(true)}>
                  Unblock
                </button>
              ) : isAsking ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-rose-700">Block in every module?</span>
                  <button type="button" disabled={busy} className={button} onClick={() => void setActive(false)}>
                    Yes, block
                  </button>
                  <button type="button" disabled={busy} className={smallButton} onClick={() => setAsking(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className={smallButton} onClick={() => setAsking(true)}>
                  Block
                </button>
              )}
            </div>
            <ActionError error={error} />
            <div className="flex flex-wrap gap-2">
              {customer.modules.map((entry) => (
                <Pill key={entry.module}>
                  {moduleName(entry.module)}: {entry.orders}
                </Pill>
              ))}
            </div>
            <TableCard columns={['Module', 'Status', 'Amount', 'Placed']} isEmpty={!customer.recentOrders.length} empty="No orders yet">
              {customer.recentOrders.map((order) => (
                <tr key={order.id}>
                  <Cell>{moduleName(order.module)}</Cell>
                  <Cell>{order.status.replaceAll('_', ' ')}</Cell>
                  <Cell>{rupees(order.totalPaise)}</Cell>
                  <Cell>{dateTime(order.createdAt)}</Cell>
                </tr>
              ))}
            </TableCard>
          </div>
        )}
      </LoadState>
    </Window>
  )
}
