import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rentalSchema, rideSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { vehicleIcon } from './Home'
import { describe, isLive, mustPay, rentalWords, rupees, shortName, showDate } from './model'
import { Chip, Failed, Header, Loading, Notice, Row, TextLink, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { useAction, useLoad } from './useLoad'

const PAGE = 20
const ridesSchema = z.array(rideSchema)
const fetchPage = (before = '') => api(`/mobility/rides?limit=${PAGE}${before && `&before=${encodeURIComponent(before)}`}`, ridesSchema)
const fetchFirst = () => fetchPage()
const fetchRentals = () => api('/mobility/rentals', z.array(rentalSchema))

/** Everything the customer booked, the newest first. */
export function Trips() {
  const { back } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const [showsRentals, setShowsRentals] = useState(false)
  return (
    <>
      <Header onBack={back} title="My trips" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <View style={box.row}>
          <Chip label="Rides and parcels" on={!showsRentals} onPress={() => setShowsRentals(false)} />
          <Chip label="Rentals" on={showsRentals} onPress={() => setShowsRentals(true)} />
        </View>
        {showsRentals ? <Rentals /> : <Rides />}
      </ScrollView>
    </>
  )
}

function Rides() {
  const { back, open } = useTaxi()
  const { data: first, error, reload } = useLoad(fetchFirst, 30_000)
  const [older, setOlder] = useState<RideDto[]>([])
  const [isEnd, setIsEnd] = useState(false)
  const more = useAction()
  if (!first) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />

  const seen = new Set(first.map(({ id }) => id))
  const rides = [...first, ...older.filter(({ id }) => !seen.has(id))]
  const loadMore = () =>
    more.run(async () => {
      const next = await fetchPage(rides.at(-1)?.createdAt)
      setOlder((now) => [...now, ...next])
      setIsEnd(next.length < PAGE)
    })
  if (rides.length === 0) return <Notice action={{ label: 'Book a ride', onPress: back }} title="No trips yet" />
  return (
    <>
      {rides.map((ride) => (
        <Row
          body={`${describe(ride).title}\n${showDate(ride.scheduledFor)}`}
          icon={ride.service === 'parcel' ? icons.parcel : vehicleIcon(ride.vehicle)}
          key={ride.id}
          on={isLive(ride.status) || mustPay(ride)}
          onPress={() => open({ id: ride.id, name: 'ride' })}
          right={rupees(ride.status === 'cancelled' ? ride.cancelFeePaise : ride.totalPaise)}
          title={`${shortName(ride.pickup.address)} to ${shortName(ride.drop.address)}`}
        />
      ))}
      {more.error !== '' && <Words style={text.error}>{more.error}</Words>}
      {first.length === PAGE && !isEnd && <TextLink label={more.busy ? 'Loading...' : 'Show older trips'} onPress={() => !more.busy && void loadMore()} />}
    </>
  )
}

function Rentals() {
  const { open } = useTaxi()
  const { data, error, reload } = useLoad(fetchRentals)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  if (data.length === 0) return <Notice action={{ label: 'Rent a car', onPress: () => open({ name: 'rent' }) }} icon={icons.key} title="No rentals yet" />
  return data.map((rental) => (
    <Row
      body={`${rentalWords[rental.status]}\n${showDate(rental.pickupAt)}`}
      icon={icons.key}
      key={rental.id}
      on={rental.duePaise > 0}
      onPress={() => open({ id: rental.id, name: 'rental' })}
      right={rupees(rental.bill?.totalPaise ?? rental.package.pricePaise)}
      title={`${rental.vehicle}, ${rental.package.label}`}
    />
  ))
}
