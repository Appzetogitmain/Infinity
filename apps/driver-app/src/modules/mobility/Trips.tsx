import { useCallback, useState } from 'react'
import { z } from 'zod'
import { rideSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { EmptyTab } from '../../EmptyTab'
import { api } from '../../api'
import { rupees, showDate } from '../../format'
import { Chip, Chips, Entry, Page, Problem, SmallButton, State, Words } from '../../parts'
import { useAction, useLoad } from '../../useLoad'
import { icons } from './icons'
import { isUnpaid } from './model'
import { useTaxi } from './store'

const PAGE = 20
const listSchema = z.array(rideSchema)
const kinds = { All: '', Completed: 'completed', Cancelled: 'cancelled' } as const
type Kind = keyof typeof kinds
const fetchTrips = (kind: Kind, before = '') =>
  api(`/mobility/driver/rides?limit=${PAGE}${kinds[kind] && `&status=${kinds[kind]}`}${before && `&before=${encodeURIComponent(before)}`}`, listSchema)

const place = (address: string) => address.split(',')[0]!.trim()
const outcome = (ride: RideDto) =>
  ride.status === 'cancelled' ? `Cancelled, ${showDate(ride.scheduledFor)}` : isUnpaid(ride) ? 'Not paid yet' : showDate(ride.scheduledFor)

/** Every trip of the driver, the newest first. */
export function Trips() {
  const { open } = useTaxi()
  const [kind, setKind] = useState<Kind>('All')
  const load = useCallback(() => fetchTrips(kind), [kind])
  const { data, error, isLoading, reload } = useLoad(load)
  const [older, setOlder] = useState<RideDto[]>([])
  const [isAll, setIsAll] = useState(false)
  const { busy, error: refused, run } = useAction()
  const trips = isLoading ? [] : [...(data ?? []), ...older]
  const refresh = () => {
    setOlder([])
    setIsAll(false)
    return reload()
  }
  const choose = (next: Kind) => {
    setKind(next)
    setOlder([])
    setIsAll(false)
  }
  const more = () =>
    run(async () => {
      const next = await fetchTrips(kind, trips.at(-1)?.createdAt)
      setOlder((now) => [...now, ...next])
      setIsAll(next.length < PAGE)
    })
  if (kind === 'All' && !isLoading && data?.length === 0) return <EmptyTab tab="trips" />
  return (
    <Page onRefresh={refresh} subtitle="Every ride and parcel" title="Trips">
      <Chips>
        {(Object.keys(kinds) as Kind[]).map((one) => (
          <Chip chosen={one === kind} key={one} label={one} onPress={() => choose(one)} />
        ))}
      </Chips>
      {!isLoading && data?.length === 0 && <Words>No {kind.toLowerCase()} trips.</Words>}
      {(isLoading || !data) && <State error={error} onRetry={() => void reload()} />}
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
