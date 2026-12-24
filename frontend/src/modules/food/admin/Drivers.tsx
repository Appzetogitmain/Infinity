import { useCallback, useState } from 'react'
import { z } from 'zod'
import { driverSchema, type Decision } from '@shared/contracts/accounts'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, Badge, DataTable, dateTime, Decide, smallButton, Two, useAction, words } from './parts'

type Status = 'pending' | 'approved' | 'rejected'
const listSchema = z.array(driverSchema)

/** Drivers are shared by all modules, so they are not under the food API. */
function Drivers({ statuses }: { statuses: Status[] }) {
  const [status, setStatus] = useState(statuses[0]!)
  const fetchDrivers = useCallback(() => adminSession.request(`/drivers?status=${status}`, listSchema), [status])
  const state = useLoad(fetchDrivers)
  const { run, busy, error } = useAction()
  const decide = (id: string, body: Decision) =>
    run(async () => {
      await adminSession.request(`/drivers/${id}/decision`, driverSchema, { method: 'POST', body })
      await state.reload()
    })

  return (
    <LoadState {...state}>
      {(drivers) => (
        <>
          <ActionError error={error} />
          <DataTable
            columns={['Name', 'Vehicle', 'Applied', 'Online', 'Status', 'Action']}
            tools={
              statuses.length > 1 &&
              statuses.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === status}
                  className={`${smallButton} ${value === status ? 'bg-neutral-900 text-white hover:bg-neutral-900' : ''}`}
                  onClick={() => setStatus(value)}
                >
                  {words(value)}
                </button>
              ))
            }
            rows={drivers.map((d) => ({
              key: d.accountId,
              search: `${d.name} ${d.phone} ${d.vehicleNumber}`,
              cells: [
                <Two top={d.name} bottom={d.phone} />,
                <Two top={words(d.vehicleType)} bottom={d.vehicleNumber} />,
                dateTime(d.createdAt),
                d.isOnline ? 'Online' : 'Offline',
                <Two top={<Badge value={d.status} />} bottom={d.rejectionReason} />,
                d.status !== 'approved' && <Decide busy={busy} onDecide={(answer) => void decide(d.accountId, answer)} />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

export const DriversPage = () => <Drivers statuses={['approved']} />
export const DriverRequestsPage = () => <Drivers statuses={['pending', 'rejected']} />
