import { useCallback, useState } from 'react'
import { z } from 'zod'
import { foodCustomerSchema } from '@shared/contracts/food'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, control, DataTable, dateTime, rupees, smallButton, Two, useAction } from './parts'

const PAGE = 50
const listSchema = z.array(foodCustomerSchema)

/** Customer accounts belong to the whole app, so they can be seen here but not changed. */
function Customers({ blocked }: { blocked: boolean }) {
  const [search, setSearch] = useState('')
  const more = useAction()
  const fetchPage = useCallback(
    (before?: string) =>
      api(
        `/customers?${new URLSearchParams({ blocked: String(blocked), limit: String(PAGE), search, ...(before ? { before } : {}) })}`,
        listSchema
      ),
    [blocked, search]
  )
  const fetchFirst = useCallback(async () => {
    const customers = await fetchPage()
    return { customers, hasMore: customers.length === PAGE }
  }, [fetchPage])
  const state = useLoad(fetchFirst)
  const loadMore = async () => {
    const next = await fetchPage(state.data?.customers.at(-1)?.createdAt)
    state.setData((now) => ({ customers: [...(now?.customers ?? []), ...next], hasMore: next.length === PAGE }))
  }

  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setSearch(String(new FormData(e.currentTarget).get('search')).trim())
        }}
      >
        <input name="search" aria-label="Name or phone" placeholder="Name or phone" className={`${control} w-64`} />
        <button type="submit" className={smallButton}>
          Find in all customers
        </button>
      </form>
      <LoadState {...state}>
        {({ customers, hasMore }) => (
          <>
            <DataTable
              columns={['Name', 'Total Order', 'Total Order Amount', 'Joining Date', 'Active/Inactive']}
              rows={customers.map((c) => ({
                key: c.id,
                search: `${c.name} ${c.phone}`,
                cells: [
                  <Two top={c.name || 'No name yet'} bottom={c.phone} />,
                  c.orders,
                  rupees(c.spentPaise),
                  dateTime(c.createdAt),
                  <Badge value={c.isActive ? 'active' : 'blocked'} />,
                ],
              }))}
            />
            {hasMore && (
              <button type="button" disabled={more.busy} className={smallButton} onClick={() => void more.run(loadMore)}>
                Load more
              </button>
            )}
            <ActionError error={more.error} />
          </>
        )}
      </LoadState>
    </>
  )
}

export const CustomersPage = () => <Customers blocked={false} />
export const BlockedCustomersPage = () => <Customers blocked />
