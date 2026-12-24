import { useCallback, useState } from 'react'
import { groceryCustomerListSchema, LIST_CAP, type GroceryCustomer } from '@shared/contracts/grocery/reports'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { amount, api, control, dateTime, Note, smallButton, Table, type Column } from './parts'

const columns: Column<GroceryCustomer>[] = [
  { label: 'Name', show: (c) => c.name || 'No name yet' },
  { label: 'Phone', show: (c) => c.phone },
  { label: 'Total Order', show: (c) => c.orders },
  amount('Total Order Amount', (c) => c.spentPaise),
  { label: 'First Order', show: (c) => dateTime(c.firstOrderAt) },
]

/** Customer accounts belong to the whole app, so they can be seen here but not changed. */
export function CustomersPage() {
  const [search, setSearch] = useState('')
  const fetchCustomers = useCallback(
    () => api(`/lists/customers?${new URLSearchParams({ search })}`, groceryCustomerListSchema),
    [search]
  )
  const state = useLoad(fetchCustomers)
  return (
    <>
      <Note>
        Customers who ordered groceries, the newest first. “Total Order” counts every order; “Total Order Amount” only what was
        delivered.
      </Note>
      {/* The box in the table searches the rows on the page. This one asks the server, for when some were left out. */}
      {(state.data?.hasMore || search) && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setSearch(String(new FormData(e.currentTarget).get('search') ?? '').trim())
          }}
        >
          <input name="search" aria-label="Name or phone" placeholder="Name or phone" maxLength={60} className={`${control} w-64`} />
          <button type="submit" className={smallButton}>
            Find in all customers
          </button>
        </form>
      )}
      <LoadState {...state}>
        {({ customers, hasMore }) => (
          <>
            <Table rows={customers} columns={columns} id={(customer) => customer.id} file="grocery-customers" />
            {hasMore && <Note>Only the newest {LIST_CAP} are shown. Use “Find in all customers” for the others.</Note>}
          </>
        )}
      </LoadState>
    </>
  )
}
