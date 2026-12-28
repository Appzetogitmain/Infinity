import { useCallback, useState } from 'react'
import { z } from 'zod'
import { driverSchema, type Decision, type DriverDto, type DriverJob } from '@shared/contracts/accounts'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { ActionError, Badge, DataTable, dateTime, Decide, Two, useAction, words } from '../kit'
import { PillTabs } from '../look'
import { AdminPage } from '../ui'

const listSchema = z.array(driverSchema)
const tabs = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
] as const
type Status = (typeof tabs)[number]['value']

const jobLabels: Record<DriverJob, string> = {
  food: 'Food delivery', grocery: 'Grocery delivery', beauty: 'Beauty products delivery', ride: 'Rides', parcel: 'Parcel', outstation: 'Outstation',
}
const jobsOf = (driver: DriverDto) => [...driver.deliveries, ...driver.services].map((job) => jobLabels[job]).join(', ')

/** Every captain (delivery partner and driver) of the platform. One captain does both deliveries and rides. */
export function Captains() {
  const [status, setStatus] = useState<Status>('')
  const fetchDrivers = useCallback(() => adminSession.request(status ? `/drivers?status=${status}` : '/drivers', listSchema), [status])
  const state = useLoad(fetchDrivers)
  const { run, busy, error } = useAction()
  const decide = (driver: DriverDto, answer: Decision) =>
    void run(async () => {
      await adminSession.request(`/drivers/${driver.accountId}/decision`, driverSchema, { method: 'POST', body: answer })
      await state.reload()
    })

  return (
    <AdminPage eyebrow="Global" title="Chosen Services">
      <PillTabs value={status} onChange={setStatus} tabs={[...tabs]} />
      <p className="text-sm text-neutral-500">
        Approve a captain once. They switch their jobs on and off in the Captain app.
      </p>
      <ActionError error={error} />
      <LoadState {...state}>
        {(drivers) => (
          <DataTable
            columns={['Name', 'Vehicle', 'Licence', 'Applied', 'Status', 'Jobs', 'Action']}
            rows={drivers.map((driver: DriverDto) => ({
              key: driver.accountId,
              search: `${driver.name} ${driver.phone} ${driver.vehicleNumber}`,
              cells: [
                <Two top={driver.name} bottom={driver.phone} />,
                <Two top={`${words(driver.vehicleType)} ${driver.vehicleModel}`} bottom={driver.vehicleNumber} />,
                driver.licenceNumber || 'Not given',
                dateTime(driver.createdAt),
                <Two top={<Badge value={driver.status} />} bottom={driver.rejectionReason} />,
                jobsOf(driver) || 'Nothing switched on',
                <Decide busy={busy} isApproved={driver.status === 'approved'} onDecide={(answer) => decide(driver, answer)} />,
              ],
            }))}
          />
        )}
      </LoadState>
    </AdminPage>
  )
}
