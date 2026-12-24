import { useCallback, useState } from 'react'
import { z } from 'zod'
import { rideSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { EmptyTab } from '../../EmptyTab'
import { api } from '../../api'
import { rupees, showDate } from '../../format'
import { Entry, Page, Problem, SmallButton, State } from '../../parts'
import { useAction, useLoad } from '../../useLoad'
import { icons } from './icons'
import { isUnpaid } from './model'
import { useTaxi } from './store'

const PAGE = 20
const listSchema = z.array(rideSchema)
const fetchTrips = (before = '') =>
  api(`/mobility/driver/rides?limit=${PAGE}${before && `&before=${encodeURIComponent(before)}`}`, listSchema)

const place = (address: string) => address.split(',')[0]!.trim()
const outcome = (ride: RideDto) =>
  ride.status === 'cancelled' ? 'Cancelled' : isUnpaid(ride) ? 'Not paid yet' : showDate(ride.scheduledFor)

/** Every trip of the driver, the newest first. */
export function Trips() {
  const { open } = useTaxi()
  const load = useCallback(() => fetchTrips(), [])
  const { data, error, reload } = useLoad(load)
  const [older, setOlder] = useState<RideDto[]>([])
  const [isAll, setIsAll] = useState(false)
  const { busy, error: refused, run } = useAction()
  const trips = [...(data ?? []), ...older]
  const more = () =>
    run(async () => {
      const next = await fetchTrips(trips.at(-1)?.createdAt)
      setOlder((now) => [...now, ...next])
      setIsAll(next.length < PAGE)
    })
  if (data?.length === 0) return <EmptyTab tab="trips" />
  return (
    <Page subtitle="Every ride and parcel" title="Trips">
      {!data && <State error={error} onRetry={() => void reload()} />}
      {trips.map((ride) => (
        <Entry
          icon={ride.service === 'parcel' ? icons.package : ride.service === 'outstation' ? icons.bag : icons.taxi}
          key={ride.id}
          onPress={() => open({ id: ride.id, name: 'trip' })}
          right={ride.status === 'cancelled' ? '' : rupees(ride.driverPaise ?? 0)}
          text={outcome(ride)}
          title={`${place(ride.pickup.address)} to ${place(ride.drop.address)}`}
        />
      ))}
      <Problem text={refused} />
      {trips.length >= PAGE && !isAll && <SmallButton disabled={busy} label="Show older trips" onPress={() => void more()} />}
    </Page>
  )
}
