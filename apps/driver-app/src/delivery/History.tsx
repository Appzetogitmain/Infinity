import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rideSchema } from '@shared/contracts/mobility'
import { StreetMap } from '../StreetMap'
import type { Marker } from '../StreetMap'
import { api } from '../api'
import { placeParts, rupees, showDate } from '../format'
import { icons } from '../modules/mobility/icons'
import {
  Chip,
  Chips,
  Entry,
  Page,
  Problem,
  SmallButton,
  State,
  Stop,
  Words,
  styles as shared,
} from '../parts'
import { Card, Label, color } from '../ui'
import { messageOf, useLoad } from '../useLoad'
import { Items } from './Items'
import { loadOrder, loadOrders } from './api'
import {
  businesses,
  unavailable,
  cancelReason,
  cashTaken,
  endedAt,
  isCancelled,
  isOver,
  names,
} from './model'
import type { Business, Delivery, DeliveryRoute } from './model'

const kinds = ['All', 'Delivered', 'Cancelled'] as const
type Kind = (typeof kinds)[number]

type Row = {
  key: string
  at: string
  icon: number
  title: string
  text: string
  paise: number | null
  route: DeliveryRoute | TripRoute
}
type TripRoute = { name: 'trip'; id: string }

const place = (address: string) => placeParts(address).name

async function loadFood(kind: Kind, business: Business): Promise<Row[]> {
  const orders = await loadOrders(business, kind === 'Delivered' ? 'status=delivered' : '')
  return orders
    .filter((order) => isOver(order) && (kind !== 'Cancelled' || isCancelled(order)))
    .map((order) => ({
      at: endedAt(order),
      icon: business === 'food' ? icons.package : icons.bag,
      key: order.key,
      paise: isCancelled(order) ? null : order.payPaise,
      route: { business, id: order.id, name: 'delivery' },
      text: `${names[business].label}, ${isCancelled(order) ? 'cancelled, ' : ''}${showDate(endedAt(order))}`,
      title: order.store.name,
    }))
}

/** Parcels are trips of the taxi module, and open on its trip page. */
async function loadParcels(kind: Kind): Promise<Row[]> {
  const status =
    kind === 'Delivered' ? '&status=completed' : kind === 'Cancelled' ? '&status=cancelled' : ''
  const trips = await api(
    `/mobility/driver/rides?service=parcel&limit=100${status}`,
    z.array(rideSchema)
  )
  return trips
    .filter(
      (trip) =>
        trip.service === 'parcel' && (trip.status === 'completed' || trip.status === 'cancelled')
    )
    .map((trip) => ({
      at: trip.scheduledFor,
      icon: icons.send,
      key: trip.id,
      paise: trip.status === 'cancelled' ? null : (trip.driverPaise ?? 0),
      route: { id: trip.id, name: 'trip' },
      text: `Parcel, ${trip.status === 'cancelled' ? 'cancelled, ' : ''}${showDate(trip.scheduledFor)}`,
      title: `${place(trip.pickup.address)} to ${place(trip.drop.address)}`,
    }))
}

/** The latest finished deliveries of every kind, the newest first. */
async function fetchHistory(kind: Kind) {
  const answers = await Promise.allSettled([
    ...businesses.map((business) => loadFood(kind, business)),
    loadParcels(kind),
  ])
  const failed = answers.find((answer) => answer.status === 'rejected')
  if (failed && answers.every((answer) => answer.status === 'rejected')) throw failed.reason
  const rows = answers
    .flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []))
    .sort((a, b) => b.at.localeCompare(a.at))
  const broken = businesses.filter((_, i) => answers[i]?.status === 'rejected')
  const problem = broken.length ? unavailable(broken) : failed ? messageOf(failed.reason) : ''
  return { problem, rows }
}

/** The Orders tab of Delivery: what runs now, and what is done. */
export function DeliveryHistory({
  now,
  onOpen,
}: {
  now: { title: string; text: string; onPress: () => void } | undefined
  onOpen: (route: DeliveryRoute | TripRoute) => void
}) {
  const [kind, setKind] = useState<Kind>('All')
  const load = useCallback(() => fetchHistory(kind), [kind])
  const { data, error, isLoading, reload } = useLoad(load)
  const rows = isLoading || !data ? [] : data.rows
  return (
    <Page onRefresh={reload} subtitle="Food, grocery, beauty, laundry and parcels" title="Orders">
      {now && (
        <Entry
          icon={icons.navigate}
          onPress={now.onPress}
          right="Now"
          text={now.text}
          title={now.title}
        />
      )}
      <Chips>
        {kinds.map((one) => (
          <Chip chosen={one === kind} key={one} label={one} onPress={() => setKind(one)} />
        ))}
      </Chips>
      {(isLoading || !data) && <State error={error} onRetry={() => void reload()} />}
      <Problem text={data?.problem} />
      {!isLoading && data && rows.length === 0 && <Words>No deliveries here yet.</Words>}
      {rows.map((row) => (
        <Entry
          icon={row.icon}
          key={row.key}
          onPress={() => onOpen(row.route)}
          right={row.paise === null ? '' : rupees(row.paise)}
          text={row.text}
          title={row.title}
        />
      ))}
      <SmallButton
        icon={icons.headset}
        label="Your help requests"
        onPress={() => onOpen({ name: 'deliveryHelp' })}
      />
    </Page>
  )
}

/** One earlier delivery. */
export function DeliveryDetail({
  business,
  id,
  onBack,
  onOpen,
}: {
  business: Business
  id: string
  onBack: () => void
  onOpen: (route: DeliveryRoute) => void
}) {
  const insets = useSafeAreaInsets()
  const load = useCallback(() => loadOrder({ business, id }), [business, id])
  const { data: order, error, reload } = useLoad(load)
  return (
    <Page
      map={order && <PlacesMap covered={insets.top} order={order} />}
      onBack={onBack}
      subtitle={order && showDate(endedAt(order))}
      title={`${names[business].label} delivery`}
    >
      {!order && <State error={error} onRetry={() => void reload()} />}
      {order && (
        <>
          <Label style={styles.kind}>Order {order.number}</Label>
          {isCancelled(order) ? (
            <Card title="Order cancelled">
              <Words>{cancelReason(order) || 'No reason was given.'}</Words>
            </Card>
          ) : (
            <Card>
              <Money label="You earned" value={order.payPaise} />
              {order.tipPaise > 0 && <Money label="Of it a tip" value={order.tipPaise} />}
              {cashTaken(order) > 0 ? (
                <Money label="Cash collected" value={cashTaken(order)} />
              ) : (
                !order.task && <Money label="Paid online" value={order.totalPaise} />
              )}
            </Card>
          )}
          <Card>
            <Stop hasNext label={order.store.name} place={order.store.address} />
            <Stop isDrop label={order.customer.name || 'Customer'} place={order.dropAddress} />
          </Card>
          <Card title="Items">
            <Items delivery={order} />
          </Card>
          <Card title="What happened">
            {order.events.map((event, i) => (
              <View key={i} style={shared.line}>
                <Label style={shared.muted}>
                  {steps[event.status] ??
                    (event.status.startsWith('cancelled') ? 'Cancelled' : event.status)}
                </Label>
                <Label style={shared.muted}>{showDate(event.at)}</Label>
              </View>
            ))}
          </Card>
          <SmallButton
            icon={icons.headset}
            label="Get help with this order"
            onPress={() =>
              onOpen({ about: { business, id: order.task?.orderId ?? id, number: order.number }, name: 'deliveryHelp' })
            }
          />
        </>
      )}
    </Page>
  )
}

const steps: Record<string, string> = {
  confirmed: 'Accepted by the store',
  created: 'Ordered',
  delivered: 'Delivered',
  picked_up: 'Picked up',
  preparing: 'Being prepared',
  ready_for_pickup: 'Ready',
  reached_drop: 'At the customer',
  reached_pickup: 'At the store',
}

function PlacesMap({ order, covered }: { order: Delivery; covered: number }) {
  const markers: Marker[] = [{ ...order.drop, id: 'drop', kind: 'drop' }]
  if (order.store.location)
    markers.unshift({ ...order.store.location, id: 'store', kind: 'pickup' })
  return <StreetMap covered={covered} fit={markers} isFixed markers={markers} style={styles.map} />
}

function Money({ label, value }: { label: string; value: number }) {
  return (
    <View accessible style={shared.line}>
      <Label style={shared.muted}>{label}</Label>
      <Label style={shared.strong}>{rupees(value)}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  kind: { color: color.amber, fontSize: 14, fontWeight: '600' },
})
