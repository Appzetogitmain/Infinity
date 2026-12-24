import { useCallback, useState } from 'react'
import { Eye, IndianRupee, Package, CalendarDays } from 'lucide-react'
import { customerDetailSchema, customerSorts, peopleCustomersSchema, type PeopleCustomer } from '@shared/contracts/food/people'
import { card, Cell, control, Field, IconButton, plainButton, SearchBox, StatCards, TableCard, Toolbar, useAction, Window } from '../../../admin/look'
import { downloadCsv, printTable } from '../../../admin/exports'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, dateTime, Note, rupees } from './parts'
import { AccountPill, Block, Contact, count, date, Initials, NameButton, RecentOrders, ServerPager, useSettled } from './PersonParts'

const PAGE = 50
/** The most rows the server gives at once. */
const EXPORT_PAGE = 500

const sorts: Record<(typeof customerSorts)[number], string> = {
  newest: 'Newest first',
  name_asc: 'Name (A-Z)',
  name_desc: 'Name (Z-A)',
  orders_asc: 'Orders (Low to High)',
  orders_desc: 'Orders (High to Low)',
}
type Filters = { orderedOn: string; joinedOn: string; status: string; sort: string; first: string }
const noFilters: Filters = { orderedOn: '', joinedOn: '', status: '', sort: 'newest', first: '' }

const getCustomers = (filters: Omit<Filters, 'first'>, search: string, offset: number, limit: number) => {
  const query = Object.entries({ ...filters, search, offset: String(offset), limit: String(limit) }).filter(([, value]) => value)
  return api(`/people/customers?${new URLSearchParams(query)}`, peopleCustomersSchema)
}

function CustomerWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const fetchCustomer = useCallback(() => api(`/people/customers/${id}`, customerDetailSchema), [id])
  const state = useLoad(fetchCustomer)
  return (
    <Window title="User Details" wide onClose={onClose}>
      <LoadState {...state}>
        {(c) => (
          <>
            <div className="flex items-center gap-4">
              <Initials name={c.name} className="size-16 text-lg" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">{c.name || 'No name yet'}</h3>
                  <AccountPill isActive={c.isActive} />
                </div>
                <p className="text-slate-600">
                  {c.phone}
                  {c.email && ` · ${c.email}`}
                </p>
                <p className="text-slate-600">Joined: {dateTime(c.createdAt)}</p>
              </div>
            </div>
            <StatCards
              stats={[
                { label: 'Total Orders', value: c.orders, note: `${count(c.delivered)} delivered, ${count(c.cancelled)} cancelled`, icon: Package },
                { label: 'Total Spent', value: rupees(c.spentPaise), note: 'Delivered orders', icon: IndianRupee, tone: 'green' },
                { label: 'Member Since', value: date(c.createdAt), icon: CalendarDays, tone: 'violet' },
              ]}
            />
            <Block title="Addresses">
              {c.addresses.length ? (
                <ul className="space-y-2">
                  {c.addresses.map((address) => (
                    <li key={`${address.line}|${address.pincode}`} className="rounded-xl border border-slate-200 px-4 py-3">
                      <p className="font-medium text-slate-900">{address.label || 'Address'}</p>
                      <p className="text-slate-600">
                        {[address.line, address.landmark, address.city].filter(Boolean).join(', ')} - {address.pincode}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">No food was sent to them yet.</p>
              )}
              <Note>Taken from their latest food orders. The address book is kept on their phone.</Note>
            </Block>
            <Block title="Recent Orders">
              <RecentOrders orders={c.recentOrders} />
            </Block>
          </>
        )}
      </LoadState>
    </Window>
  )
}

/** Customer accounts belong to the whole app, so they can be seen here but not changed. */
function Customers({ onlyBlocked }: { onlyBlocked: boolean }) {
  const [filters, setFilters] = useState(noFilters)
  const [text, setText] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string>()
  const close = useCallback(() => setOpen(undefined), [])
  const exporting = useAction()
  const search = useSettled(text.trim())
  const { orderedOn, joinedOn, sort } = filters
  const status = onlyBlocked ? 'blocked' : filters.status
  /** "Choose First": at most this many. */
  const most = Math.max(0, Math.floor(Number(filters.first))) || Infinity
  const offset = page * PAGE
  const limit = Math.max(1, Math.min(PAGE, most - offset))
  const fetchPage = useCallback(
    () => getCustomers({ orderedOn, joinedOn, status, sort }, search, offset, limit),
    [orderedOn, joinedOn, status, sort, search, offset, limit]
  )
  const state = useLoad(fetchPage)
  const set = (change: Partial<Filters>) => {
    setFilters((now) => ({ ...now, ...change }))
    setPage(0)
  }

  /** Everyone who fits the filters, not only the page that is open. */
  const exportAll = (save: (columns: string[], rows: (string | number)[][]) => void) =>
    exporting.run(async () => {
      const rows: PeopleCustomer[] = []
      for (;;) {
        const size = Math.min(EXPORT_PAGE, most - rows.length)
        const next = await getCustomers({ orderedOn, joinedOn, status, sort }, search, rows.length, size)
        rows.push(...next.rows)
        if (!next.rows.length || rows.length >= Math.min(next.total, most)) break
      }
      save(
        ['SI', 'Name', 'Phone', 'Email', 'Total Order', 'Total Order Amount (Rs)', 'Joining Date', 'Status'],
        rows.map((c, index) => [index + 1, c.name, c.phone, c.email ?? '', c.orders, c.spentPaise / 100, date(c.createdAt), c.isActive ? 'Active' : 'Blocked'])
      )
    })
  const file = onlyBlocked ? 'blocked-customers' : 'customers'
  const title = onlyBlocked ? 'Blocked Customers' : 'Customers'

  return (
    <div className="space-y-6">
      <div className={`${card} space-y-4 p-6`}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Field label="Order Date">
            <input type="date" value={orderedOn} onChange={(e) => set({ orderedOn: e.target.value })} className={control} />
          </Field>
          <Field label="Customer Joining Date">
            <input type="date" value={joinedOn} onChange={(e) => set({ joinedOn: e.target.value })} className={control} />
          </Field>
          {!onlyBlocked && (
            <Field label="Customer Status">
              <select value={filters.status} onChange={(e) => set({ status: e.target.value })} className={control}>
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="blocked">Blocked</option>
              </select>
            </Field>
          )}
          <Field label="Sort By">
            <select value={sort} onChange={(e) => set({ sort: e.target.value })} className={control}>
              {customerSorts.map((value) => (
                <option key={value} value={value}>
                  {sorts[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Choose First">
            <input type="number" min={1} placeholder="Ex: 100" value={filters.first} onChange={(e) => set({ first: e.target.value })} className={control} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className={plainButton} onClick={() => set(noFilters)}>
            Reset Filters
          </button>
          {state.data && (
            <span className="text-sm text-slate-500">
              Showing {count(state.data.rows.length)} of {count(Math.min(state.data.total, most))} customers
            </span>
          )}
        </div>
      </div>
      <Toolbar note="Orders and amounts are from Food. Blocking an account stops it in the whole app, so it cannot be done from the Food pages.">
        <SearchBox
          label="Search by name, phone or email"
          value={text}
          onChange={(value) => {
            setText(value)
            setPage(0)
          }}
        />
        <button type="button" disabled={exporting.busy} className={plainButton} onClick={() => void exportAll((columns, rows) => printTable(title, columns, rows.map((row) => row.map(String))))}>
          PDF
        </button>
        <button type="button" disabled={exporting.busy} className={plainButton} onClick={() => void exportAll((columns, rows) => downloadCsv(file, columns, rows))}>
          Excel
        </button>
      </Toolbar>
      <ActionError error={exporting.error} />
      <LoadState {...state}>
        {({ rows, total }) => (
          <TableCard
            columns={['SI', 'Name', 'Contact Information', 'Total Order', 'Total Order Amount', 'Joining Date', 'Active/Blocked', { label: 'Actions', className: 'text-right' }]}
            isEmpty={!rows.length}
            empty={onlyBlocked ? 'No blocked customers' : 'No customers found'}
            footer={<ServerPager page={page} size={PAGE} total={Math.min(total, most)} onPage={setPage} />}
          >
            {rows.map((c, index) => (
              <tr key={c.id} className="hover:bg-slate-50/80">
                <Cell>{offset + index + 1}</Cell>
                <Cell>
                  <NameButton name={c.name} onOpen={() => setOpen(c.id)} />
                </Cell>
                <Cell>
                  <Contact phone={c.phone} email={c.email} />
                </Cell>
                <Cell>{count(c.orders)}</Cell>
                <Cell className="whitespace-nowrap">{rupees(c.spentPaise)}</Cell>
                <Cell className="whitespace-nowrap">{dateTime(c.createdAt)}</Cell>
                <Cell>
                  <AccountPill isActive={c.isActive} />
                </Cell>
                <Cell className="text-right">
                  <IconButton icon={Eye} label={`View ${c.name || c.phone}`} onClick={() => setOpen(c.id)} />
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {open && <CustomerWindow id={open} onClose={close} />}
    </div>
  )
}

export const CustomersPage = () => <Customers onlyBlocked={false} />
export const BlockedCustomersPage = () => <Customers onlyBlocked />
