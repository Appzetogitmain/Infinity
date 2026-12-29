import { useCallback, useEffect, useState } from 'react'
import { customerWalletsSchema } from '@shared/contracts/payments'
import { Wallet } from '../../modules/mobility/admin/People'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { rupees } from '../kit'
import { Cell, SearchBox, smallButton, TableCard } from '../look'

const PAGE = 50

/** What each customer has in their wallet. One wallet pays for every module. */
export function Wallets() {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<{ id: string; name: string }>()

  // The server searches, so it is asked once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim())
      setPage(0)
    }, 350)
    return () => clearTimeout(timer)
  }, [typed])

  const fetchPage = useCallback(() => {
    const query = new URLSearchParams({ offset: String(page * PAGE), limit: String(PAGE), ...(search && { search }) })
    return adminSession.request(`/wallets?${query}`, customerWalletsSchema)
  }, [page, search])
  const state = useLoad(fetchPage)

  return (
    <div className="space-y-5">
      {open && (
        <Wallet
          key={open.id}
          person={open}
          addLabel="Add money (+)"
          note="One wallet for all services"
          onClose={() => setOpen(undefined)}
          onChanged={state.reload}
        />
      )}
      <div className="flex justify-end">
        <SearchBox label="Search name or phone" value={typed} onChange={(value) => setTyped(value.slice(0, 80))} />
      </div>
      <LoadState {...state}>
        {({ rows, total, heldPaise }) => (
          <div className="space-y-3">
            <p className="text-slate-600">
              In all customer wallets together: <span className="font-bold text-slate-900">{rupees(heldPaise)}</span>
            </p>
            <TableCard
              columns={['Customer', 'Phone', 'Wallet amount', { label: 'Action', className: 'text-right' }]}
              isEmpty={!rows.length}
              empty="No customers found"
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
                  <Cell>{customer.phone}</Cell>
                  <Cell className="whitespace-nowrap font-semibold">{rupees(customer.balancePaise)}</Cell>
                  <Cell className="text-right">
                    <button type="button" className={smallButton} onClick={() => setOpen(customer)}>
                      View / Add money
                    </button>
                  </Cell>
                </tr>
              ))}
            </TableCard>
          </div>
        )}
      </LoadState>
    </div>
  )
}
