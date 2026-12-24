import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { driverSchema, driverServices, type Decision, type DriverDto } from '@shared/contracts/accounts'
import { passengerSchema, reviewSchema, taxiDriverSchema, type TaxiDriverDto } from '@shared/contracts/mobility'
import { adminWithdrawalSchema, walletSchema } from '@shared/contracts/payments'
import { Section } from '../../../admin/ui'
import {
  ActionError, Badge, button, control, DataTable, dateTime, Decide, Field, rupees, smallButton, toPaise, Two, useAction, words,
} from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api, mapLink, serviceNames } from './api'

const rated = (rating: number | null) => (rating === null ? 'None yet' : `${rating.toFixed(1)} of 5`)

/* ---------- Drivers ---------- */

/** What a driver may do. Without a tick they get no rides. */
function Services({ driver, busy, onSave }: { driver: DriverDto; busy: boolean; onSave: (services: string[]) => void }) {
  return (
    <span className="flex gap-3">
      {driverServices.map((service) => (
        <label key={service} className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            disabled={busy}
            checked={driver.services.includes(service)}
            onChange={(e) => onSave(e.target.checked ? [...driver.services, service] : driver.services.filter((one) => one !== service))}
          />
          {serviceNames[service]}
        </label>
      ))}
    </span>
  )
}

const validity = ({ licenceUntil, insuranceUntil }: DriverDto) =>
  [licenceUntil && `Until ${licenceUntil}`, insuranceUntil && `insurance until ${insuranceUntil}`].filter(Boolean).join(', ')

/** Applications and services are shared by every module, so they are not under the taxi API. */
const applicationsPage = (statuses: DriverDto['status'][]) =>
  function ApplicationsPage() {
    const [status, setStatus] = useState(statuses[0]!)
    const fetchDrivers = useCallback(() => adminSession.request(`/drivers?status=${status}`, z.array(driverSchema)), [status])
    const state = useLoad(fetchDrivers)
    const { run, busy, error } = useAction()
    const send = (path: string, method: 'POST' | 'PUT', body: object) =>
      run(async () => {
        await adminSession.request(`/drivers/${path}`, driverSchema, { method, body })
        await state.reload()
      })
    return (
      <LoadState {...state}>
        {(drivers) => (
          <>
            <ActionError error={error} />
            <DataTable
              columns={['Name', 'Vehicle', 'Licence', 'Applied', 'Status', 'May do', 'Action']}
              tools={statuses.length > 1 && statuses.map((value) => (
                <button key={value} type="button" aria-pressed={value === status} className={`${smallButton} ${value === status ? 'bg-neutral-900 text-white hover:bg-neutral-900' : ''}`} onClick={() => setStatus(value)}>
                  {words(value)}
                </button>
              ))}
              rows={drivers.map((driver) => ({
                key: driver.accountId,
                search: `${driver.name} ${driver.phone} ${driver.vehicleNumber}`,
                cells: [
                  <Two top={driver.name} bottom={driver.phone} />,
                  <Two top={`${words(driver.vehicleType)} ${driver.vehicleModel}`} bottom={driver.vehicleNumber} />,
                  <Two top={driver.licenceNumber || 'Not given'} bottom={validity(driver)} />,
                  dateTime(driver.createdAt),
                  <Two top={<Badge value={driver.status} />} bottom={driver.rejectionReason} />,
                  <Services driver={driver} busy={busy} onSave={(services) => void send(`${driver.accountId}/services`, 'PUT', { services })} />,
                  <Decide busy={busy} isApproved={driver.status === 'approved'} onDecide={(answer: Decision) => void send(`${driver.accountId}/decision`, 'POST', answer)} />,
                ],
              }))}
            />
          </>
        )}
      </LoadState>
    )
  }
export const JoinRequestsPage = applicationsPage(['pending', 'rejected'])
export const DriverServicesPage = applicationsPage(['approved'])

/** Balance and history of one person, and cash that was handed in. */
function Wallet({ person, onClose, onChanged }: { person: { id: string; name: string }; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { id } = person
  const fetchWallet = useCallback(() => adminSession.request(`/wallets/${id}`, walletSchema), [id])
  const state = useLoad(fetchWallet)
  const { run, busy, error } = useAction()
  // The same key until it worked, so a second try never books the money twice.
  const [key, setKey] = useState(() => crypto.randomUUID())
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const amountPaise = toPaise(String(data.get('amount'))) * (data.get('direction') === 'take' ? -1 : 1)
    const saved = await run(async () => {
      const body = { amountPaise, note: data.get('note') }
      state.setData(await adminSession.request(`/wallets/${id}/adjustments`, walletSchema, { method: 'POST', body, headers: { 'Idempotency-Key': key } }))
      setKey(crypto.randomUUID())
      await onChanged()
    })
    if (saved) form.reset()
  }
  return (
    <Section title={`Balance of ${person.name || 'this person'}`} note="Below zero is what a driver owes from cash rides">
      <LoadState {...state}>
        {(wallet) => (
          <>
            <p className="text-2xl font-bold">{rupees(wallet.balancePaise)}</p>
            <form onSubmit={add} className="flex flex-wrap items-end gap-3">
              <Field label="Change">
                <select name="direction" className={control}>
                  <option value="add">Cash received (+)</option>
                  <option value="take">Take off (−)</option>
                </select>
              </Field>
              <Field label="Amount (₹)"><input name="amount" type="number" required min={0.01} step={0.01} className={control} /></Field>
              <Field label="Reason"><input name="note" required minLength={3} maxLength={200} className={control} /></Field>
              <button type="submit" disabled={busy} className={button}>Save</button>
              <button type="button" className={smallButton} onClick={onClose}>Close</button>
            </form>
            <ActionError error={error} />
            <DataTable
              columns={['Date', 'What', 'Amount', 'Note']}
              rows={wallet.entries.map((entry) => ({
                key: entry.id, search: `${entry.kind} ${entry.note}`,
                cells: [dateTime(entry.createdAt), words(entry.kind.replaceAll('.', ' ')), rupees(entry.amountPaise), entry.note],
              }))}
            />
          </>
        )}
      </LoadState>
    </Section>
  )
}

const fetchTaxiDrivers = () => api('/drivers', z.array(taxiDriverSchema))
const driversPage = (keep: (driver: TaxiDriverDto) => boolean) =>
  function TaxiDriversPage() {
    const state = useLoad(fetchTaxiDrivers)
    const [open, setOpen] = useState<TaxiDriverDto>()
    return (
      <LoadState {...state}>
        {(drivers) => (
          <>
            {open && <Wallet key={open.id} person={open} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
            <DataTable
              columns={['Driver', 'Vehicle', 'May do', 'Now', 'Trips', 'Earned', 'Rating', 'Balance', 'Action']}
              rows={drivers.filter(keep).map((driver) => ({
                key: driver.id,
                search: `${driver.name} ${driver.phone} ${driver.vehicleNumber}`,
                cells: [
                  <Two top={driver.name} bottom={driver.phone} />,
                  <Two top={words(driver.vehicleType)} bottom={driver.vehicleNumber} />,
                  driver.services.map((service) => serviceNames[service]).join(', ') || 'Nothing yet',
                  <Two
                    top={driver.rideId ? 'On a trip' : driver.isOnline ? 'Online' : 'Offline'}
                    bottom={driver.location && <a className="underline" href={mapLink(driver.location)} target="_blank" rel="noreferrer">{driver.locatedAt ? dateTime(driver.locatedAt) : 'On map'}</a>}
                  />,
                  driver.completed,
                  rupees(driver.earnedPaise),
                  rated(driver.rating),
                  rupees(driver.balancePaise),
                  <button type="button" className={smallButton} onClick={() => setOpen(driver)}>Balance</button>,
                ],
              }))}
            />
          </>
        )}
      </LoadState>
    )
  }
export const TaxiDriversPage = driversPage(() => true)
export const ActiveDriversPage = driversPage((driver) => driver.isOnline)
export const NegativeBalancePage = driversPage((driver) => driver.balancePaise < 0)

const fetchReviews = () => api('/reviews', z.array(reviewSchema))
export function RatingsPage() {
  return (
    <LoadState {...useLoad(fetchReviews)}>
      {(reviews) => (
        <DataTable
          columns={['Date', 'Driver', 'Customer', 'Rating', 'Review']}
          rows={reviews.map((one) => ({
            key: one.rideId, search: `${one.driver} ${one.customer} ${one.review}`,
            cells: [dateTime(one.createdAt), one.driver, one.customer, `${one.rating} of 5`, one.review],
          }))}
        />
      )}
    </LoadState>
  )
}

/* ---------- Passengers ---------- */

const fetchPassengers = () => api('/passengers', z.array(passengerSchema))
export function PassengersPage() {
  const state = useLoad(fetchPassengers)
  const [open, setOpen] = useState<{ id: string; name: string }>()
  return (
    <LoadState {...state}>
      {(passengers) => (
        <>
          {open && <Wallet key={open.id} person={open} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
          <DataTable
            columns={['Passenger', 'Rides', 'Cancelled', 'Spent', 'Owes', 'Balance', 'Last ride', 'Action']}
            rows={passengers.map((one) => ({
              key: one.id, search: `${one.name} ${one.phone}`,
              cells: [
                <Two top={one.name || 'No name'} bottom={one.phone} />, one.rides, one.cancelled, rupees(one.spentPaise), rupees(one.duePaise),
                rupees(one.balancePaise), dateTime(one.lastRideAt),
                <button type="button" className={smallButton} onClick={() => setOpen(one)}>Balance</button>,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

/* ---------- Withdrawals ---------- */

const fetchWithdrawals = () => adminSession.request('/withdrawals', z.array(adminWithdrawalSchema))
export function WithdrawalsPage() {
  const state = useLoad(fetchWithdrawals)
  const { run, busy, error } = useAction()
  const decide = (id: string, body: Decision) =>
    run(async () => {
      await adminSession.request(`/withdrawals/${id}/decision`, z.null(), { method: 'POST', body })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(rows) => (
        <>
          <p className="text-xs text-neutral-500">
            Send the money yourself first, then choose Approve. This page only records it. Every look at it is recorded, because it shows bank details.
          </p>
          <ActionError error={error} />
          <DataTable
            columns={['Asked', 'Driver', 'Amount', 'Pay to', 'Status', 'Action']}
            rows={rows.map(({ id, account, payTo, ...row }) => ({
              key: id, search: `${account.name} ${account.phone}`,
              cells: [
                dateTime(row.createdAt),
                <Two top={account.name} bottom={account.phone} />,
                rupees(row.amountPaise),
                payTo.type === 'upi' ? payTo.upiId : <Two top={`${payTo.name}, ${payTo.accountNumber}`} bottom={payTo.ifsc} />,
                <Two top={<Badge value={row.status} />} bottom={row.rejectionReason} />,
                row.status === 'pending' && <Decide busy={busy} onDecide={(answer) => void decide(id, answer)} />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}
