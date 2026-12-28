import { useCallback, useEffect, useState } from 'react'
import { customerDetailSchema, customerSorts, customersSchema, type Customer } from '@shared/contracts/customers'
import { customerDetailSchema as foodCustomerSchema } from '@shared/contracts/food/people'
import { customerDetailSchema as groceryCustomerSchema, customerPageSchema, deskCustomerSchema } from '@shared/contracts/grocery/admin-desk'
import { api as foodApi } from '../../modules/food/admin/parts'
import { api as groceryApi } from '../../modules/grocery/admin/parts'
import { Wallet } from '../../modules/mobility/admin/People'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { downloadCsv, printTable } from '../exports'
import { ActionError, button, Cell, control, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, useAction, Window } from '../look'
import { moduleNames } from '../menu'
import { AdminPage } from '../ui'

const PAGE = 50
/** The most rows the server gives at once. */
const EXPORT_PAGE = 500
const sortNames: Record<(typeof customerSorts)[number], string> = {
  newest: 'Newest first',
  name_asc: 'Name: A to Z',
  name_desc: 'Name: Z to A',
  orders_asc: 'Orders: low to high',
  orders_desc: 'Orders: high to low',
}
const noFilters = { orderedOn: '', joinedOn: '', sort: 'newest' }
const statusTabs = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'blocked', label: 'Blocked' },
] as const
type Status = (typeof statusTabs)[number]['value']

const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })
const moduleName = (id: string) => moduleNames[id] ?? id

const getCustomers = (values: Record<string, string>) => {
  const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value))
  return adminSession.request(`/customers?${query}`, customersSchema)
}

/** Grocery keeps its own block on cash orders. Without Grocery, nobody is marked. */
const fetchCashBlocked = () =>
  groceryApi('/customers?first=500', customerPageSchema).then(
    (page) => new Set(page.customers.filter((one) => one.isCashBlocked).map((one) => one.id)),
    () => new Set<string>()
  )

const AccountPill = ({ isActive }: { isActive: boolean }) => <Pill tone={isActive ? 'green' : 'red'}>{isActive ? 'Active' : 'Blocked'}</Pill>

/** Every customer of the platform. One account orders from every module. */
export function Customers({ onlyBlocked = false }: { onlyBlocked?: boolean }) {
  const [status, setStatus] = useState<Status>(onlyBlocked ? 'blocked' : '')
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string>()
  const [filters, setFilters] = useState(noFilters)
  const exporting = useAction()
  const cashBlocked = useLoad(fetchCashBlocked)
  const set = (name: keyof typeof noFilters) => (e: { target: { value: string } }) => {
    setFilters({ ...filters, [name]: e.target.value })
    setPage(0)
  }

  // The server searches, so it is asked once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim())
      setPage(0)
    }, 350)
    return () => clearTimeout(timer)
  }, [typed])

  const fetchPage = useCallback(
    () => getCustomers({ ...filters, status, search, offset: String(page * PAGE), limit: String(PAGE) }),
    [filters, page, status, search]
  )
  const state = useLoad(fetchPage)
  const close = useCallback(() => setOpen(undefined), [])

  /** Everyone who fits the filters, not only the page that is open. */
  const exportAll = (save: (columns: string[], rows: string[][]) => void) =>
    exporting.run(async () => {
      const all: Customer[] = []
      for (;;) {
        const next = await getCustomers({ ...filters, status, search, offset: String(all.length), limit: String(EXPORT_PAGE) })
        all.push(...next.rows)
        if (!next.rows.length || all.length >= next.total) break
      }
      save(
        ['Name', 'Phone', 'Email', 'Orders', 'Spent (Rs)', 'Joined', 'Status'],
        all.map((c) => [c.name, c.phone, c.email ?? '', String(c.orders), String(c.spentPaise / 100), dateTime(c.createdAt), c.isActive ? 'Active' : 'Blocked'])
      )
    })
  const file = onlyBlocked ? 'blocked-customers' : 'customers'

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
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Order date">
          <input type="date" max="9999-12-31" value={filters.orderedOn} onChange={set('orderedOn')} className={control} />
        </Field>
        <Field label="Joining date">
          <input type="date" max="9999-12-31" value={filters.joinedOn} onChange={set('joinedOn')} className={control} />
        </Field>
        <Field label="Sort by">
          <select value={filters.sort} onChange={set('sort')} className={control}>
            {customerSorts.map((value) => (
              <option key={value} value={value}>
                {sortNames[value]}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" className={plainButton} onClick={() => { setFilters(noFilters); setTyped(''); setPage(0) }}>
          Reset filters
        </button>
        <button type="button" disabled={exporting.busy} className={plainButton} onClick={() => void exportAll((columns, rows) => printTable('Customers', columns, rows))}>
          PDF
        </button>
        <button type="button" disabled={exporting.busy} className={plainButton} onClick={() => void exportAll((columns, rows) => downloadCsv(file, columns, rows))}>
          Excel
        </button>
      </div>
      <ActionError error={exporting.error} />
      <LoadState {...state}>
        {({ rows, total }) => (
          <TableCard
            columns={['Name', 'Contact', 'Orders', 'Spent', 'Joined', 'Status', { label: 'Action', className: 'text-right' }]}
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
                <Cell className="font-semibold text-slate-900">
                  {customer.name || 'No name yet'} {cashBlocked.data?.has(customer.id) && <Pill tone="red">COD blocked</Pill>}
                </Cell>
                <Cell>
                  <p>{customer.phone}</p>
                  {customer.email && <p className="text-xs text-slate-500">{customer.email}</p>}
                </Cell>
                <Cell>{customer.orders.toLocaleString('en-IN')}</Cell>
                <Cell className="whitespace-nowrap">{rupees(customer.spentPaise)}</Cell>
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
      {open && (
        <CustomerWindow id={open} onClose={close} onChanged={() => Promise.all([state.reload(), cashBlocked.reload()])} />
      )}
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
            <p className="text-slate-700">
              {customer.orders.toLocaleString('en-IN')} orders, {rupees(customer.spentPaise)} spent on those delivered or completed
            </p>
            <div className="flex flex-wrap gap-2">
              {customer.modules.map((entry) => (
                <Pill key={entry.module}>
                  {moduleName(entry.module)}: {entry.orders}
                </Pill>
              ))}
            </div>
            <FromModules id={id} name={customer.name} onChanged={onChanged} />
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

/** What Food and Grocery know about a customer. One that is off, or has nothing on them, adds nothing. */
const fetchFromModules = async (id: string) => {
  const [food, grocery] = await Promise.all([
    foodApi(`/people/customers/${id}`, foodCustomerSchema).catch(() => undefined),
    groceryApi(`/customers/${id}`, groceryCustomerSchema).catch(() => undefined),
  ])
  const addresses = [
    ...(food?.addresses ?? []).map((a) => `${a.label ? `${a.label}: ` : ''}${[a.line, a.landmark, a.city].filter(Boolean).join(', ')} - ${a.pincode}`),
    ...(grocery?.addresses ?? []).map((a) => `${a.label ? `${a.label}: ` : ''}${a.text}`),
  ]
  return { addresses: [...new Set(addresses)], grocery }
}

/** Addresses, the block on grocery cash orders, and the wallet. */
function FromModules({ id, name, onChanged }: { id: string; name: string; onChanged: () => Promise<unknown> }) {
  const fetchExtra = useCallback(() => fetchFromModules(id), [id])
  const state = useLoad(fetchExtra)
  const { run, busy, error } = useAction()
  const [showBalance, setShowBalance] = useState(false)
  const setCashBlock = (isCashBlocked: boolean) =>
    run(async () => {
      await groceryApi(`/customers/${id}`, deskCustomerSchema, { method: 'PATCH', body: { isCashBlocked } })
      await Promise.all([state.reload(), onChanged()])
    })
  return (
    <LoadState {...state}>
      {({ addresses, grocery }) => (
        <div className="space-y-4">
          <section>
            <h4 className="font-semibold text-slate-900">Addresses</h4>
            {addresses.map((address) => (
              <p key={address} className="text-slate-700">
                {address}
              </p>
            ))}
            {!addresses.length && <p className="text-slate-500">No addresses yet</p>}
          </section>
          <div className="flex flex-wrap gap-2">
            {grocery && (
              <button type="button" disabled={busy} className={plainButton} onClick={() => void setCashBlock(!grocery.isCashBlocked)}>
                {grocery.isCashBlocked ? 'Unblock cash on delivery for groceries' : 'Block cash on delivery for groceries'}
              </button>
            )}
            <button type="button" className={plainButton} onClick={() => setShowBalance(!showBalance)}>
              Wallet
            </button>
          </div>
          <ActionError error={error} />
          {showBalance && (
            <Wallet person={{ id, name }} addLabel="Add money (+)" note="One wallet for all services" onClose={() => setShowBalance(false)} onChanged={onChanged} />
          )}
        </div>
      )}
    </LoadState>
  )
}
