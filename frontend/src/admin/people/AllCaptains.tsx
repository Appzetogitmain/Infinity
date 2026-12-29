import { useCallback, useState } from 'react'
import { z } from 'zod'
import { driverSchema, type Decision, type DriverDto, type DriverJob } from '@shared/contracts/accounts'
import { deliveryPartnerSchema, type DeliveryPartnerDto } from '@shared/contracts/food/people'
import { taxiDriverSchema, type TaxiDriverDto } from '@shared/contracts/mobility'
import { captainWalletsSchema } from '@shared/contracts/payments'
import { PartnerWindow } from '../../modules/food/admin/DriverWindows'
import { api as foodApi } from '../../modules/food/admin/parts'
import { ExportButtons } from '../../modules/food/admin/PersonParts'
import { api as taxiApi, mapLink } from '../../modules/mobility/admin/api'
import { Wallet } from '../../modules/mobility/admin/People'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { ActionError, Decide, rupees, smallButton, Two, useAction, words } from '../kit'
import { Cell, control, Pill, PillTabs, SearchBox, TableCard, Toolbar, usePager } from '../look'

const jobLabels: Record<DriverJob, string> = {
  ride: 'Rides', parcel: 'Parcel', outstation: 'Outstation', food: 'Food', grocery: 'Grocery', beauty: 'Beauty', laundry: 'Laundry',
}
const jobsOf = (driver: DriverDto): DriverJob[] => [...driver.deliveries, ...driver.services]

/** One captain with what each kind of work knows about them. A part is missing while its module is switched off. */
type Captain = { driver: DriverDto; delivery?: DeliveryPartnerDto; ride?: TaxiDriverDto; balancePaise: number }

const fetchCaptains = async () => {
  const [drivers, deliveries, rides, wallets] = await Promise.all([
    adminSession.request('/drivers?status=approved', z.array(driverSchema)),
    foodApi('/people/delivery-partners?status=approved', z.array(deliveryPartnerSchema)).catch(() => undefined),
    taxiApi('/drivers', z.array(taxiDriverSchema)).catch(() => undefined),
    adminSession.request('/captain-wallets', captainWalletsSchema),
  ])
  const captains: Captain[] = drivers.map((driver) => ({
    driver,
    delivery: deliveries?.find((one) => one.accountId === driver.accountId),
    ride: rides?.find((one) => one.id === driver.accountId),
    balancePaise: wallets.rows.find((one) => one.id === driver.accountId)?.balancePaise ?? 0,
  }))
  return { captains, missing: [!deliveries && 'Food delivery', !rides && 'Ride'].filter(Boolean).join(' and ') }
}

type Presence = 'all' | 'online' | 'offline'
const orDash = (value: number | undefined) => (value === undefined ? '—' : value)

/** Every approved captain, once, whatever jobs they do. */
export function AllCaptains() {
  const state = useLoad(fetchCaptains)
  return <LoadState {...state}>{(data) => <Captains {...data} reload={state.reload} />}</LoadState>
}

function Captains({ captains, missing, reload }: { captains: Captain[]; missing: string; reload: () => Promise<unknown> }) {
  const [query, setQuery] = useState('')
  const [presence, setPresence] = useState<Presence>('all')
  const [job, setJob] = useState<DriverJob | ''>('')
  const [viewing, setViewing] = useState<DeliveryPartnerDto>()
  const [paying, setPaying] = useState<{ id: string; name: string }>()
  const closeView = useCallback(() => setViewing(undefined), [])
  const { run, busy, error } = useAction()

  const found = captains.filter(
    ({ driver }) =>
      `${driver.name} ${driver.phone} ${driver.vehicleNumber}`.toLowerCase().includes(query.trim().toLowerCase()) &&
      (presence === 'all' || driver.isOnline === (presence === 'online')) &&
      (!job || jobsOf(driver).includes(job))
  )
  const { shown, pager } = usePager(found)
  const online = captains.filter(({ driver }) => driver.isOnline).length

  const decide = (id: string, answer: Decision) =>
    void run(async () => {
      await adminSession.request(`/drivers/${id}/decision`, driverSchema, { method: 'POST', body: answer })
      await reload()
    })

  return (
    <div className="space-y-4">
      {missing && <p className="text-sm text-amber-700">{missing} figures are not available: that module is switched off or did not answer.</p>}
      <Toolbar
        note={
          <PillTabs
            value={presence}
            onChange={setPresence}
            tabs={[
              { value: 'all', label: 'All', count: captains.length },
              { value: 'online', label: 'Online', count: online },
              { value: 'offline', label: 'Offline', count: captains.length - online },
            ]}
          />
        }
      >
        <SearchBox label="Search by name, phone or vehicle" value={query} onChange={setQuery} />
        <select aria-label="Job" value={job} onChange={(e) => setJob(e.target.value as DriverJob | '')} className={control}>
          <option value="">All jobs</option>
          {Object.entries(jobLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ExportButtons
          title="Captains"
          file="captains"
          columns={['Name', 'Phone', 'Vehicle', 'Jobs', 'Rides', 'Food deliveries', 'Wallet (Rs, minus is cash held)', 'Status']}
          rows={found.map(({ driver, delivery, ride, balancePaise }) => [
            driver.name,
            driver.phone,
            driver.vehicleNumber,
            jobsOf(driver).map((one) => jobLabels[one]).join(', '),
            ride?.completed ?? '',
            delivery?.deliveries ?? '',
            balancePaise / 100,
            driver.isOnline ? 'Online' : 'Offline',
          ])}
        />
      </Toolbar>
      <ActionError error={error} />
      {paying && <Wallet key={paying.id} person={paying} onClose={() => setPaying(undefined)} onChanged={reload} />}
      <TableCard
        columns={['Captain', 'Jobs', 'Now', 'Rides', 'Food deliveries', 'Wallet', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty="No captains found"
        footer={pager}
      >
        {shown.map(({ driver, delivery, ride, balancePaise }) => (
          <tr key={driver.accountId}>
            <Cell>
              <Two top={driver.name || 'No name yet'} bottom={`${driver.phone} · ${words(driver.vehicleType)} ${driver.vehicleNumber}`} />
            </Cell>
            <Cell>
              <div className="flex max-w-64 flex-wrap gap-1">
                {jobsOf(driver).map((one) => (
                  <Pill key={one}>{jobLabels[one]}</Pill>
                ))}
                {!jobsOf(driver).length && <span className="text-slate-500">Nothing switched on</span>}
              </div>
            </Cell>
            <Cell>
              <Pill tone={driver.isOnline ? 'blue' : 'grey'}>{ride?.rideId ? 'On a trip' : driver.isOnline ? 'Online' : 'Offline'}</Pill>
              {ride?.location && (
                <a className="mt-1 block text-xs underline" href={mapLink(ride.location)} target="_blank" rel="noreferrer">
                  On map
                </a>
              )}
            </Cell>
            <Cell>
              <Two top={orDash(ride?.completed)} bottom={<span className="whitespace-nowrap">{ride ? (ride.rating === null ? 'Not rated' : `${ride.rating.toFixed(1)} of 5`) : ''}</span>} />
            </Cell>
            <Cell>{orDash(delivery?.deliveries)}</Cell>
            <Cell>
              <Two
                top={<span className={`whitespace-nowrap ${balancePaise < 0 ? 'text-rose-600' : balancePaise > 0 ? 'text-emerald-700' : ''}`}>{rupees(Math.abs(balancePaise))}</span>}
                bottom={balancePaise < 0 ? 'Cash held' : balancePaise > 0 ? 'Earnings' : ''}
              />
            </Cell>
            <Cell>
              <div className="flex items-start justify-end gap-2 whitespace-nowrap">
                {delivery && (
                  <button type="button" className={smallButton} onClick={() => setViewing(delivery)}>
                    View
                  </button>
                )}
                {ride && (
                  <button type="button" className={smallButton} onClick={() => setPaying({ id: driver.accountId, name: driver.name })}>
                    Wallet
                  </button>
                )}
                <Decide busy={busy} isApproved onDecide={(answer) => decide(driver.accountId, answer)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {viewing && <PartnerWindow partner={viewing} onClose={closeView} />}
    </div>
  )
}
