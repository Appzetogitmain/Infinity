import { useCallback, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { rideSchema, taxiDriverSchema, taxiReportSchema, zoneSchema, type TaxiReport } from '@shared/contracts/mobility'
import { Section } from '../../../admin/ui'
import { Cards, control, DataTable, Field, rupees } from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, serviceNames } from './api'
import { ZoneMap } from './ZoneMap'

/** Loads the report for the days the admin picks. Money is counted from completed rides. */
function Report({ children }: { children: (report: TaxiReport) => ReactNode }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const fetchReport = useCallback(() => {
    const query = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })
    return api(`/report?${query}`, taxiReportSchema)
  }, [from, to])
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Field label="From"><input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={control} /></Field>
        <Field label="To" note="Empty is the last 30 days"><input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={control} /></Field>
      </div>
      <LoadState {...useLoad(fetchReport)}>{children}</LoadState>
    </>
  )
}

const moneyColumns = ['Rides', 'Completed', 'Cancelled', 'Billed', 'To drivers', 'To the platform', 'Discounts', 'Tips']
const moneyCells = (row: TaxiReport['total']) => [
  row.rides, row.completed, row.cancelled, rupees(row.billedPaise), rupees(row.driverPaise), rupees(row.platformPaise), rupees(row.discountPaise),
  rupees(row.tipPaise),
]
const Services = ({ report }: { report: TaxiReport }) => (
  <Section title="By type" note={`${report.from} to ${report.to}`}>
    <DataTable
      columns={['Type', ...moneyColumns]}
      rows={report.services.map((row) => ({ key: row.service, search: row.service, cells: [serviceNames[row.service] ?? row.service, ...moneyCells(row)] }))}
    />
  </Section>
)
const Days = ({ report }: { report: TaxiReport }) => (
  <Section title="By day" note="A ride counts on the day it was booked, in Indian time">
    <DataTable columns={['Day', ...moneyColumns]} rows={report.days.toReversed().map((row) => ({ key: row.day, search: row.day, cells: [row.day, ...moneyCells(row)] }))} />
  </Section>
)

const Now = ({ now }: { now: TaxiReport['now'] }) => (
  <Cards
    cards={[
      ['Looking for a driver', now.searching], ['On a trip', now.onTrip], ['Booked for later', now.scheduled], ['Drivers online', now.driversOnline],
      ['Drivers waiting for approval', now.driversWaiting], ['Open emergencies', now.openSos], ['Open tickets', now.openTickets],
    ]}
  />
)

export const DashboardPage = () => (
  <Report>
    {(report) => (
      <>
        <Section title="Now" note="At the moment this page was opened"><Now now={report.now} /></Section>
        <Section title="Money" note={`Completed rides from ${report.from} to ${report.to}`}>
          <Cards
            cards={[
              ['Billed', rupees(report.total.billedPaise)], ['To the platform', rupees(report.total.platformPaise)], ['To drivers', rupees(report.total.driverPaise)],
              ['Discounts', rupees(report.total.discountPaise)], ['Rides', report.total.rides], ['Completed', report.total.completed],
              ['Cancelled', report.total.cancelled], ['Tips', rupees(report.total.tipPaise)],
            ]}
          />
        </Section>
        <Services report={report} />
      </>
    )}
  </Report>
)
export const EarningsPage = () => <Report>{(report) => <><Services report={report} /><Days report={report} /></>}</Report>

/* ---------- Maps ---------- */

const fetchFleet = async () => {
  const [zones, drivers] = await Promise.all([api('/zones', z.array(zoneSchema)), api('/drivers', z.array(taxiDriverSchema))])
  return { zones: zones.filter((zone) => zone.isActive), drivers: drivers.filter((driver) => driver.isOnline) }
}
export function FleetMapPage() {
  const state = useLoad(fetchFleet)
  return (
    <LoadState {...state}>
      {({ zones, drivers }) => (
        <Section title="Drivers online" note={`Green is free, amber is on a trip. ${drivers.length} online. Point at a dot for the name.`}>
          <ZoneMap
            zones={zones}
            dots={drivers.flatMap((driver) => driver.location ? [{ id: driver.id, label: `${driver.name}, ${driver.vehicleNumber}`, tone: driver.rideId ? 'busy' as const : 'free' as const, ...driver.location }] : [])}
          />
        </Section>
      )}
    </LoadState>
  )
}

const HOT_RIDES = 100
const fetchDemand = async () => {
  const [zones, rides] = await Promise.all([api('/zones', z.array(zoneSchema)), api(`/rides?limit=${HOT_RIDES}`, z.array(rideSchema))])
  return { zones: zones.filter((zone) => zone.isActive), rides }
}
export function HeatMapPage() {
  return (
    <LoadState {...useLoad(fetchDemand)}>
      {({ zones, rides }) => (
        <Section title="Where rides start" note={`The pickups of the last ${HOT_RIDES} rides. Darker is busier.`}>
          <ZoneMap zones={zones} dots={rides.map((ride) => ({ ...ride.pickup, id: ride.id, label: ride.pickup.address, tone: 'heat' as const }))} />
        </Section>
      )}
    </LoadState>
  )
}
