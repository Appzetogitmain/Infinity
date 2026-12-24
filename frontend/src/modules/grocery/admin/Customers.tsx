import { useCallback, useState } from 'react'
import { Ban, Eye, MapPin, ShoppingBag, Wallet } from 'lucide-react'
import {
  customerDetailSchema, customerPageSchema, deskCustomerSchema, type CustomerChange, type CustomerDetail, type customerSorts, type DeskCustomer,
} from '@shared/contracts/grocery/admin-desk'
import { downloadCsv } from '../../../admin/exports'
import { Cell, control, ExportButton, Field, IconButton, Pill, plainButton, SearchBox, StatCards, Switch, TableCard, Toolbar, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Filters, queryOf, StatusPill, useNewest, useSettled } from './desk'
import { ActionError, api, dateTime, rupees, Two, useAction } from './parts'

const sorts: Record<(typeof customerSorts)[number], string> = {
  newest: 'Newest first',
  name_asc: 'Name: A to Z',
  name_desc: 'Name: Z to A',
  orders_asc: 'Orders: low to high',
  orders_desc: 'Orders: high to low',
}
const noFilters = { orderedOn: '', joinedOn: '', status: '', sort: 'newest', first: '' }
const nameOf = (customer: DeskCustomer) => customer.name || 'No name yet'
const change = (id: string, body: CustomerChange) => api(`/customers/${id}`, deskCustomerSchema, { method: 'PATCH', body })

/** A customer account is for the whole app, so switching it off blocks Food and the others too. The admin is asked first. */
const isSure = (customer: DeskCustomer) =>
  !customer.isActive || window.confirm(`Block ${nameOf(customer)}? They cannot use the whole app, not only Grocery, until you switch them on again.`)

export function CustomersPage() {
  const [filters, setFilters] = useState(noFilters)
  const [text, setText] = useState('')
  const search = useSettled(text)
  const query = queryOf({ ...filters, search })
  const fetchCustomers = useCallback(() => api(`/customers?${query}`, customerPageSchema), [query])
  const state = useNewest(fetchCustomers)
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<string>()
  const customers = state.data?.customers ?? []
  const { shown, start, pager } = usePager(customers)
  const set = (name: keyof typeof noFilters) => (e: { target: { value: string } }) => setFilters({ ...filters, [name]: e.target.value })
  const toggle = (customer: DeskCustomer) => {
    if (!isSure(customer)) return
    void run(async () => {
      await change(customer.id, { isActive: !customer.isActive })
      await state.reload()
    })
  }

  return (
    <>
      <Filters
        note={state.data && `Showing ${customers.length} of ${state.data.total.toLocaleString('en-IN')} customers who ordered groceries`}
        onReset={() => {
          setFilters(noFilters)
          setText('')
        }}
      >
        <Field label="Order Date">
          <input type="date" max="9999-12-31" value={filters.orderedOn} onChange={set('orderedOn')} className={control} />
        </Field>
        <Field label="Customer Joining Date">
          <input type="date" max="9999-12-31" value={filters.joinedOn} onChange={set('joinedOn')} className={control} />
        </Field>
        <Field label="Customer Status">
          <select value={filters.status} onChange={set('status')} className={control}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="blocked">Inactive</option>
          </select>
        </Field>
        <Field label="Sort By">
          <select value={filters.sort} onChange={set('sort')} className={control}>
            {Object.entries(sorts).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Choose First">
          <select value={filters.first} onChange={set('first')} className={control}>
            <option value="">All (up to 500)</option>
            {[10, 25, 50, 100].map((first) => (
              <option key={first}>{first}</option>
            ))}
          </select>
        </Field>
      </Filters>
      <Toolbar note="Total Order counts every order. Total Order Amount counts only what was delivered.">
        <SearchBox value={text} onChange={setText} label="Search name, phone or email" />
        <ExportButton
          disabled={!customers.length}
          onClick={() =>
            downloadCsv(
              'grocery-customers',
              ['Name', 'Email', 'Phone', 'Total Order', 'Total Order Amount', 'Joining Date', 'Status'],
              customers.map((c) => [nameOf(c), c.email, c.phone, c.orders, c.spentPaise / 100, dateTime(c.joinedAt), c.isActive ? 'Active' : 'Inactive'])
            )
          }
        />
      </Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {() => (
          <TableCard
            columns={['Sl', 'Name', 'Contact Information', 'Total Order', 'Total Order Amount', 'Joining Date', 'Active/Inactive', 'Actions']}
            isEmpty={!customers.length}
            empty="No customers found"
            emptyNote="Customers appear here after their first grocery order"
            footer={pager}
          >
            {shown.map((customer, index) => (
              <tr key={customer.id} className="hover:bg-slate-50/80">
                <Cell>{start + index + 1}</Cell>
                <Cell className="font-medium text-slate-900">
                  {nameOf(customer)} {customer.isCashBlocked && <Pill tone="red">COD blocked</Pill>}
                </Cell>
                <Cell>
                  <Two top={customer.phone} bottom={customer.email} />
                </Cell>
                <Cell>{customer.orders}</Cell>
                <Cell>{rupees(customer.spentPaise)}</Cell>
                <Cell className="whitespace-nowrap">{dateTime(customer.joinedAt)}</Cell>
                <Cell>
                  <Switch on={customer.isActive} label={`${nameOf(customer)} is active`} disabled={busy} onChange={() => toggle(customer)} />
                </Cell>
                <Cell>
                  <IconButton icon={Eye} label="View Details" onClick={() => setOpen(customer.id)} />
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {open && <Details id={open} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
    </>
  )
}

function Details({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const fetchDetail = useCallback(() => api(`/customers/${id}`, customerDetailSchema), [id])
  const state = useLoad(fetchDetail)
  const { run, busy, error } = useAction()
  const save = (body: CustomerChange) =>
    void run(async () => {
      await change(id, body)
      await Promise.all([state.reload(), onChanged()])
    })
  return (
    <Window wide title="User Details" onClose={onClose}>
      <LoadState {...state}>
        {(customer) => (
          <>
            <Person customer={customer} />
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4">
              <div>
                <p className="font-semibold text-slate-900">Cash on Delivery (COD) Block</p>
                <p className="text-xs text-slate-500">
                  {customer.isCashBlocked ? 'This customer cannot order groceries with cash.' : 'This customer can order groceries with cash.'}
                </p>
              </div>
              <button type="button" disabled={busy} className={plainButton} onClick={() => save({ isCashBlocked: !customer.isCashBlocked })}>
                <Ban className="size-4" /> {customer.isCashBlocked ? 'Unblock COD' : 'Block COD'}
              </button>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4">
              <div>
                <p className="font-semibold text-slate-900">Account</p>
                <p className="text-xs text-slate-500">It is one account for the whole app.</p>
              </div>
              <Switch on={customer.isActive} label="The account is active" disabled={busy} onChange={(isActive) => isSure(customer) && save({ isActive })} />
            </div>
            <ActionError error={error} />
          </>
        )}
      </LoadState>
    </Window>
  )
}

const Person = ({ customer }: { customer: CustomerDetail }) => (
  <>
    <div>
      <p className="text-lg font-bold text-slate-900">{nameOf(customer)}</p>
      <p className="text-slate-600">{[customer.phone, customer.email].filter(Boolean).join(' · ')}</p>
      <p className="text-xs text-slate-500">Joined {dateTime(customer.joinedAt)}</p>
    </div>
    <StatCards
      stats={[
        { label: 'Total Orders', value: customer.orders, icon: ShoppingBag },
        { label: 'Total Spent', value: rupees(customer.spentPaise), icon: Wallet, tone: 'green' },
      ]}
    />
    <section className="space-y-2">
      <h3 className="font-semibold text-slate-900">Addresses</h3>
      {customer.addresses.map((address) => (
        <p key={address.text} className="flex items-start gap-2 text-slate-700">
          <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
          <span>
            {address.label && <strong>{address.label}: </strong>}
            {address.text}
          </span>
        </p>
      ))}
      {!customer.addresses.length && <p className="text-slate-500">No addresses</p>}
    </section>
    <section className="space-y-2">
      <h3 className="font-semibold text-slate-900">Recent Orders</h3>
      <TableCard columns={['Order ID', 'Seller', 'Date', 'Amount', 'Status']} isEmpty={!customer.recent.length} empty="No orders yet">
        {customer.recent.map((order) => (
          <tr key={order.id}>
            <Cell className="font-medium text-slate-900">{order.number}</Cell>
            <Cell>{order.store}</Cell>
            <Cell>{dateTime(order.createdAt)}</Cell>
            <Cell>{rupees(order.totalPaise)}</Cell>
            <Cell>
              <StatusPill status={order.status} />
            </Cell>
          </tr>
        ))}
      </TableCard>
    </section>
  </>
)
