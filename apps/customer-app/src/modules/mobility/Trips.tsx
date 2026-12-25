import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rentalSchema, rideSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Label, color, themed } from '../../ui'
import { Picture } from './Vehicles'
import { isBusy, isLive, mustPay, rentalWords, rupees, serviceNames, shortName, showDate } from './model'
import { Chip, Chips, Failed, Header, Notice, Skeleton, TextLink, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { useAction, useLoad } from './useLoad'

const PAGE = 20
const ridesSchema = z.array(rideSchema)
const fetchPage = (before = '') => api(`/mobility/rides?limit=${PAGE}${before && `&before=${encodeURIComponent(before)}`}`, ridesSchema)
const fetchFirst = () => fetchPage()
const fetchRentals = () => api('/mobility/rentals', z.array(rentalSchema))

const filters = ['All', 'Active', 'Completed', 'Cancelled', 'Rentals'] as const
type Filter = (typeof filters)[number]
const isShown = (ride: RideDto, filter: Filter) =>
  filter === 'All' ||
  (filter === 'Active' && (isLive(ride.status) || ride.status === 'scheduled' || mustPay(ride))) ||
  (filter === 'Completed' && ride.status === 'completed') ||
  (filter === 'Cancelled' && ride.status === 'cancelled')

/** A word and a colour for how a ride stands. */
function stateOf(ride: RideDto): [word: string, tint: string] {
  if (ride.status === 'scheduled') return ['Scheduled', color.brand]
  if (isLive(ride.status)) return [ride.status === 'searching' ? 'Searching' : 'On the way', color.brand]
  if (mustPay(ride)) return ['Payment due', '#B45309']
  if (ride.status === 'completed') return ['Completed', '#0B7A4B']
  return [isBusy(ride) ? 'No driver' : 'Cancelled', color.red]
}

/** Everything the customer booked, the newest first. */
export function Trips({ isInFront }: { isInFront: boolean }) {
  const { back, open, reset } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const [filter, setFilter] = useState<Filter>('All')
  const { data: first, error, reload } = useLoad(fetchFirst, isInFront ? 30_000 : 0)
  const rentals = useLoad(fetchRentals, isInFront ? 30_000 : 0)
  const [older, setOlder] = useState<RideDto[]>([])
  const [isEnd, setIsEnd] = useState(false)
  const more = useAction()
  const refresh = useAction()

  const seen = new Set(first?.map(({ id }) => id))
  const all = [...(first ?? []), ...older.filter(({ id }) => !seen.has(id))]
  const rides = all.filter((ride) => isShown(ride, filter))
  const loadMore = () =>
    more.run(async () => {
      const next = await fetchPage(all.at(-1)?.createdAt)
      setOlder((now) => [...now, ...next])
      setIsEnd(next.length < PAGE)
    })
  const canLoadMore = first?.length === PAGE && !isEnd

  const failed = filter === 'Rentals' ? !rentals.data && rentals.error : !first && error
  const isWaiting = filter === 'Rentals' ? !rentals.data : !first
  return (
    <>
      <Header onBack={back} title="My trips" />
      <ScrollView
        contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}
        refreshControl={
          <RefreshControl colors={[color.brand]} onRefresh={() => void refresh.run(() => Promise.all([reload(), rentals.reload()]))} refreshing={refresh.busy} tintColor={color.brand} />
        }
      >
        <Chips>
          {filters.map((one) => (
            <Chip key={one} label={one} on={one === filter} onPress={() => setFilter(one)} />
          ))}
        </Chips>
        {failed ? (
          <Failed error={failed} onRetry={() => void (filter === 'Rentals' ? rentals.reload() : reload())} />
        ) : isWaiting ? (
          [0, 1, 2, 3].map((i) => <Skeleton height={92} key={i} width="100%" />)
        ) : filter === 'Rentals' ? (
          rentals.data?.length ? (
            rentals.data.map((rental) => (
              <Card
                facts={[rentalWords[rental.status], showDate(rental.pickupAt)]}
                imageUrl={rental.imageUrl}
                isOpen={rental.duePaise > 0}
                key={rental.id}
                kind="car"
                onPress={() => open({ id: rental.id, name: 'rental' })}
                price={rupees(rental.bill?.totalPaise ?? (rental.estimatePaise || rental.package.pricePaise))}
                title={`${rental.vehicle}, ${rental.package.label}`}
              />
            ))
          ) : (
            <Notice action={{ label: 'Rent a vehicle', onPress: () => open({ name: 'rent' }) }} icon={icons.key} title="No rentals yet" />
          )
        ) : rides.length === 0 && !canLoadMore ? (
          <Notice action={{ label: 'Book a ride', onPress: () => reset({ name: 'book' }) }} title={filter === 'All' ? 'No trips yet' : 'No trips here'} />
        ) : (
          rides.map((ride) => {
            const [word, tint] = stateOf(ride)
            return (
              <Card
                facts={[ride.service === 'ride' ? ride.vehicle : serviceNames[ride.service], showDate(ride.scheduledFor)]}
                imageUrl={ride.vehicleImageUrl}
                isOpen={isLive(ride.status) || mustPay(ride)}
                key={ride.id}
                kind={ride.vehicleKind}
                onPress={() => open({ id: ride.id, name: 'ride' })}
                price={rupees(ride.status === 'cancelled' ? ride.cancelFeePaise : ride.totalPaise)}
                state={[word, tint]}
                title={`${shortName(ride.pickup.address)} → ${shortName(ride.drop.address)}`}
              />
            )
          })
        )}
        {more.error !== '' && <Words style={text.error}>{more.error}</Words>}
        {filter !== 'Rentals' && canLoadMore && (
          <View style={styles.more}>
            <TextLink label={more.busy ? 'Loading…' : 'Show older trips'} onPress={() => !more.busy && void loadMore()} />
          </View>
        )}
      </ScrollView>
    </>
  )
}

function Card({
  kind,
  imageUrl,
  title,
  facts,
  price,
  state,
  isOpen,
  onPress,
}: {
  kind: 'bike' | 'auto' | 'car'
  imageUrl: string
  title: string
  facts: string[]
  price: string
  state?: [word: string, tint: string]
  isOpen: boolean
  onPress: () => void
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [box.card, box.row, isOpen && styles.open, pressed && styles.pressed]}>
      <View style={styles.picture}>
        <Picture height={44} imageUrl={imageUrl} kind={kind} width={62} />
      </View>
      <View style={box.fill}>
        <Label style={text.small}>{facts.join(' · ')}</Label>
        <Words style={styles.title}>{title}</Words>
        {state && <Label style={[styles.state, { color: state[1] }]}>{state[0]}</Label>}
      </View>
      <Label style={styles.price}>{price}</Label>
    </Pressable>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.7 },
  open: { borderColor: color.brand, borderWidth: 1.5 },
  picture: { alignItems: 'center', backgroundColor: color.field, borderRadius: 14, height: 54, justifyContent: 'center', width: 72 },
  title: { color: color.text, fontSize: 14.5, fontWeight: '700' },
  state: { fontSize: 12.5, fontWeight: '700', marginTop: 2 },
  price: { color: color.text, fontSize: 16, fontWeight: '800' },
  more: { alignItems: 'center', paddingVertical: 8 },
}))
