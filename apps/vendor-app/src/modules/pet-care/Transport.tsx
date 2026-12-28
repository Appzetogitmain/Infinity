import { useCallback, useState } from 'react'
import { tripOfferSchema, tripSchema, vehicleSchema } from '@shared/contracts/pet-care/transport'
import type { TripDto, TripOffer, VehicleDto } from '@shared/contracts/pet-care/transport'
import { Car } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Loading, Page, Row, Segment, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { crateWords, tripWords, wayWords, whenWords } from './TransportParts'
import { TripPage } from './TransportTrip'
import { VehicleForm, Vehicles } from './TransportVehicles'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { isOpen, rupees, timeLeft, toneOf } from './model'
import { PetLine } from './parts'
import { whyOf } from './why'

const offersSchema = z.array(tripOfferSchema)
const tripsSchema = z.array(tripSchema)
const vehiclesSchema = z.array(vehicleSchema)
type Route = { name: 'list' } | { name: 'trip'; id: string } | { name: 'vehicle'; vehicle?: VehicleDto | undefined }

/** Trips to take, the own trips, and the vehicles that our team has checked. */
export function TransportWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'trip' } : { name: 'list' }, onBack)
  const load = useCallback(async () => {
    const [offers, trips, vehicles] = await Promise.all([api(`${path}/trip-offers`, offersSchema), api(`${path}/trips`, tripsSchema), api(`${path}/vehicles`, vehiclesSchema)])
    return { offers, trips, vehicles }
  }, [path])
  const { data, error, reload } = useLoad(load, 15_000)
  const refresh = useCallback(() => Promise.all([reload(), onChanged()]), [onChanged, reload])
  const [tab, setTab] = useState<'trips' | 'vehicles'>('trips')

  if (page.name === 'vehicle') return <VehicleForm onBack={back} onDone={refresh} path={path} vehicle={page.vehicle} />
  if (page.name === 'trip') {
    const offer = data?.offers.find(({ id }) => id === page.id)
    if (offer) return <Page onBack={back} onRefresh={reload} title="New trip"><Offer offer={offer} onChanged={refresh} path={path} /></Page>
    return <TripPage id={page.id} key={page.id} onBack={back} onChanged={refresh} path={path} />
  }
  if (!data) return <Page onBack={back} title="Pet transport">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { offers, trips, vehicles } = data
  const isReady = vehicles.some(({ approvalStatus, isActive }) => approvalStatus === 'approved' && isActive)
  const current = trips.filter(({ status }) => isOpen(status)).reverse()
  const past = trips.filter(({ status }) => !isOpen(status))
  return (
    <Page onBack={back} onRefresh={reload} title="Pet transport">
      <Segment onChange={setTab} options={[['trips', 'Trips', offers.length], ['vehicles', 'Vehicles']]} value={tab} />
      {error ? <Text tone="danger">{error}</Text> : null}
      {tab === 'vehicles' ? <Vehicles onChanged={refresh} onEdit={(vehicle) => open({ name: 'vehicle', vehicle })} path={path} vehicles={vehicles} /> : (
        <>
          {!isReady && (
            <Box alert>
              <Strong>You get no trips yet</Strong>
              <Text>Only vehicles that our team has approved get trips with pets.</Text>
              <Button label="See my vehicles" onPress={() => setTab('vehicles')} tone="soft" />
            </Box>
          )}
          {isReady && !provider.isAccepting && <Text tone="danger">You take no new requests now. Switch them on on the first page.</Text>}
          <Heading>New trips near you</Heading>
          {offers.length === 0 && <Empty icon={Car}>New trips ring here while you take requests.</Empty>}
          {offers.map((offer) => <Offer key={offer.id} offer={offer} onChanged={refresh} onTaken={() => open({ id: offer.id, name: 'trip' })} path={path} />)}
          {current.length > 0 && <Heading>Your trips</Heading>}
          {current.map((trip) => <TripCard key={trip.id} onPress={() => open({ id: trip.id, name: 'trip' })} trip={trip} />)}
          {past.length > 0 && <Heading>Past</Heading>}
          {past.map((trip) => <TripCard key={trip.id} onPress={() => open({ id: trip.id, name: 'trip' })} trip={trip} />)}
        </>
      )}
    </Page>
  )
}

function TripCard({ trip, onPress }: { trip: TripDto; onPress: () => void }) {
  return (
    <Box alert={trip.isNext || trip.isLate || trip.status === 'incident'} onPress={onPress}>
      <Row>
        <Fill><Strong>{whenWords(trip)}</Strong></Fill>
        <Tag label={trip.isNext ? 'Take the pet over' : trip.isLate ? 'Late' : tripWords[trip.status]} tone={trip.isNext || trip.isLate ? 'danger' : toneOf(trip.status)} />
      </Row>
      <Text>{trip.pet.name} · {trip.pickup.line || trip.pickup.city} to {trip.drop.line || trip.drop.city}</Text>
      <Text size="caption" tone="muted">{wayWords(trip)}</Text>
    </Box>
  )
}

/** A trip nobody took yet. The addresses and phone numbers come after accepting. */
function Offer({ offer, path, onChanged, onTaken }: { offer: TripOffer; path: string; onChanged: () => Promise<unknown>; onTaken?: () => void }) {
  const say = useSay()
  const now = useNow()
  const [busy, run] = useBusy()
  const [picked, setPicked] = useState<string>()
  const vehicleId = offer.vehicles.find(({ id }) => id === picked)?.id ?? offer.vehicles[0]?.id
  const accept = () =>
    void run(async () => {
      try {
        await api(`${path}/trips/${offer.id}/accept`, tripSchema, { body: { vehicleId }, method: 'POST' })
        onTaken?.()
      } catch (e) {
        say(whyOf(e))
      }
      await onChanged()
    })
  return (
    <Box alert>
      <Row>
        <Fill><Strong>{whenWords(offer)}</Strong></Fill>
        <Strong>{rupees(offer.earnPaise)}</Strong>
      </Row>
      <Text>{offer.from} to {offer.to}</Text>
      <Text size="caption" tone="muted">{wayWords(offer)} · the pickup is {offer.distanceKm} km from you</Text>
      <PetLine pet={offer.pet} />
      <Text>{crateWords(offer)}{offer.travelsAlong ? ' · the owner travels along' : ''}</Text>
      {offer.handlingNote ? <Text size="caption">{offer.handlingNote}</Text> : null}
      {offer.vehicles.length > 1 && <Choices label="Vehicle" onPress={setPicked} options={offer.vehicles.map(({ id, name, plate }) => [id, `${name} ${plate}`] as const)} value={vehicleId} />}
      <Text size="caption" tone="danger">{timeLeft(offer.searchUntil, now)}</Text>
      <Button busy={busy} label="Take this trip" onPress={accept} />
    </Box>
  )
}
