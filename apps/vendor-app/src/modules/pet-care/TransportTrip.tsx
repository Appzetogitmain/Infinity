import { useCallback, useState } from 'react'
import { Linking } from 'react-native'
import { providerSchema } from '@shared/contracts/pet-care'
import { otherVehicleSchema, tripSchema } from '@shared/contracts/pet-care/transport'
import type { TripDto } from '@shared/contracts/pet-care/transport'
import { CupSoda, IndianRupee, MapPin, Phone, TriangleAlert } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { locate } from '../../location'
import { Box, Button, Failed, Fill, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { CashSheet, GiveOverSheet, LoadSheet, crateWords, tripWords, wayWords, whenWords } from './TransportParts'
import { EventSheet, StartSheet, TripProblemSheet } from './TransportSheets'
import { isTracked, rupees, showClock, toneOf } from './model'
import { Line, PetLine, Photos } from './parts'
import { whyOf } from './why'

const callTo = (phone: string) => `tel:+91${phone.replace(/^\+91/, '')}`
type Place = { latitude: number; longitude: number }
const wayTo = ({ latitude, longitude }: Place) => `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`

type Open = 'receive' | 'start' | 'return' | 'stop' | 'problem' | 'cash' | 'giveBack' | 'clinics' | 'others' | 'takeOver' | 'refuse' | 'back'
/** One trip, from the pickup to the receiver, with the way back and the change to another vehicle. */
export function TripPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/trips/${id}`
  const load = useCallback(() => api(at, tripSchema), [at])
  const { data: trip, error, reload } = useLoad(load, 10_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const act = async (step: string, body: object = {}, schema: z.ZodType = tripSchema) => {
    await api(`${at}/${step}`, schema, { body, method: 'POST' })
    await onChanged()
  }
  const sending = (step: string, schema?: z.ZodType) => (body: object) => act(step, body, schema).then(reload)
  const tap = (work: () => Promise<unknown>) =>
    void run(async () => {
      try {
        await work()
      } catch (e) {
        say(whyOf(e))
      }
    })
  const link = (url: string) => void Linking.openURL(url).catch(() => say('This phone cannot open it.'))
  /** The trip is no longer theirs then, so the page closes. */
  const leave = (step: string) => tap(async () => {
    await act(step, {}, z.null())
    onBack()
  })
  const arrive = () => tap(async () => sending('arrive')({ location: await locate() }))
  // Asks for the location first: without it the owner would see an empty map.
  const start = async (body: object) => {
    await locate()
    await sending('start')(body)
  }

  if (!trip) return <Page onBack={onBack} title="Trip">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { customer, pet, status, waiting } = trip
  const isOnTheWay = isTracked(status)
  const isWithPet = isOnTheWay || status === 'pet_received'
  const isBreakDue = trip.breakDueAt !== null && Date.parse(trip.breakDueAt) <= now
  const mayBringBack = waiting?.backFrom ? Date.parse(waiting.backFrom) <= now : false

  if (trip.isNext) {
    return (
      <Page
        onBack={onBack}
        onRefresh={reload}
        overlay={open === 'takeOver' ? <LoadSheet codeOf="the other driver" onClose={close} onSend={sending('take-over')} pet={pet.name} /> : undefined}
        title={`Take ${pet.name} over`}
      >
        <Box alert>
          <Strong>The vehicle of {trip.driver?.name ?? 'the driver'} cannot go on</Strong>
          <Text>Drive there, check your crate, and take {pet.name} over with the code of the other driver.</Text>
          {trip.driver && <Button icon={Phone} label={`Call ${trip.driver.name}`} onPress={() => link(callTo(trip.driver!.phone))} tone="soft" />}
          {trip.meetAt && <Button icon={MapPin} label="Show the way" onPress={() => link(wayTo(trip.meetAt!))} tone="soft" />}
          <Button label={`Take ${pet.name} over`} onPress={() => setOpen('takeOver')} />
        </Box>
        <Box>
          <PetLine pet={pet} />
          <Text>{crateWords(trip)}</Text>
          {trip.handlingNote ? <Text>{trip.handlingNote}</Text> : null}
          <Text size="caption" tone="muted">{trip.pickup.city} to {trip.drop.city}. You see the address after you have the pet.</Text>
        </Box>
        <Link danger disabled={busy} label="I cannot come" onPress={() => leave('refuse-over')} />
      </Page>
    )
  }

  const overlay =
    open === 'receive' ? <LoadSheet codeOf="the owner" onClose={close} onSend={sending('receive')} pet={pet.name} />
    : open === 'start' ? <StartSheet onClose={close} onSend={start} pet={pet.name} />
    : open === 'return' ? <GiveOverSheet codeOf={trip.isBack ? 'The owner' : trip.receiver.name} onClose={close} onSend={sending('return')} pet={pet.name} />
    : open === 'stop' ? <EventSheet onClose={close} onSend={sending('events', z.null())} />
    : open === 'problem' ? <TripProblemSheet isWithPet={isWithPet} onClose={close} onSend={sending('problem')} />
    : open === 'cash' ? <CashSheet onClose={close} onSend={sending('cash')} paise={trip.duePaise} />
    : open === 'clinics' ? <ClinicsSheet at={at} onClose={close} onOpen={link} />
    : open === 'others' ? <OthersSheet asked={trip.next?.name} at={at} onClose={close} onSend={sending('give-to')} />
    : open === 'giveBack' ? (
      <Sheet onClose={close} title="Give this trip back?">
        <Text tone="muted">We look for another driver. Do this as early as you can. You do not get this trip again.</Text>
        <Button busy={busy} label="I cannot come" onPress={() => leave('give-back')} tone="danger" />
      </Sheet>
    ) : open === 'back' ? (
      <Sheet onClose={close} title={`Bring ${pet.name} back?`}>
        <Text tone="muted">Nobody came in the time that the owner agreed to. The owner gets a new code for the pickup, and pays for the way back.</Text>
        <Button busy={busy} label="Bring back to the pickup" onPress={() => { close(); tap(() => sending('back')({})) }} />
      </Sheet>
    ) : undefined

  return (
    <Page onBack={onBack} onRefresh={reload} overlay={overlay} title={`Trip with ${pet.name}`}>
      <Box alert={status === 'incident' || trip.isLate}>
        <Row>
          <Fill><Strong>{whenWords(trip)}</Strong></Fill>
          <Tag label={trip.isLate ? 'Late' : tripWords[status]} tone={trip.isLate ? 'danger' : toneOf(status)} />
        </Row>
        <Text tone="muted">{wayWords(trip)}</Text>
        {trip.cancelReason ? <Text tone="muted">{trip.cancelReason}</Text> : null}
        {waiting && <Text>You wait since {showClock(waiting.since)}. It is free until {showClock(waiting.freeUntil)}{waiting.paise > 0 ? `, and costs the owner ${rupees(waiting.paise)} so far` : ''}.</Text>}
        {status === 'assigned' && !waiting && <Button busy={busy} label="I am at the pickup" onPress={arrive} tone="soft" />}
        {status === 'assigned' && <Button label="Check the crate and take the pet" onPress={() => setOpen('receive')} />}
        {status === 'pet_received' && <Button label="Start the trip" onPress={() => setOpen('start')} />}
        {isOnTheWay && <Strong>Never leave {pet.name} alone in a parked vehicle.</Strong>}
        {isOnTheWay && <Text size="caption" tone="muted">The owner sees where you are until you hand the pet over.</Text>}
        {isWithPet && trip.duePaise > 0 && <Button icon={IndianRupee} label={`Take ${rupees(trip.duePaise)} in cash`} onPress={() => setOpen('cash')} tone="soft" />}
        {status === 'returned' && trip.duePaise > 0 && <Button icon={IndianRupee} label={`Take ${rupees(trip.duePaise)} in cash`} onPress={() => setOpen('cash')} />}
      </Box>

      {(status === 'incident' || trip.needsVehicle) && <Trouble isBusy={busy} onOpen={setOpen} onPhone={link} trip={trip} />}
      {isOnTheWay && trip.breakDueAt && (
        <Box alert={isBreakDue}>
          <Strong>{isBreakDue ? `${pet.name} needs a water break now` : `Next water break at ${showClock(trip.breakDueAt)}`}</Strong>
          <Button busy={busy} icon={CupSoda} label="We had a water break" onPress={() => tap(() => sending('events', z.null())({ at: new Date().toISOString(), id: newId(), kind: 'water', note: '' }))} tone={isBreakDue ? 'primary' : 'soft'} />
          <Link label="Write down another stop" onPress={() => setOpen('stop')} />
        </Box>
      )}
      {isOnTheWay && (
        <Box>
          {trip.isBack ? <Strong>Bring {pet.name} back to the pickup</Strong> : <Strong>{trip.receiver.name} receives {pet.name}</Strong>}
          {!trip.isBack && !waiting && <Button busy={busy} label="I am at the drop" onPress={arrive} tone="soft" />}
          {waiting?.backFrom && (
            <>
              <Text>Nobody there? Call first. {trip.ifAbsent.contact ? `After ${trip.ifAbsent.waitMinutes} minutes call ${trip.ifAbsent.contact.name}.` : ''}</Text>
              {trip.ifAbsent.contact && <Button icon={Phone} label={`Call ${trip.ifAbsent.contact.name}`} onPress={() => link(callTo(trip.ifAbsent.contact!.phone))} tone="soft" />}
              {mayBringBack ? <Button label={`Bring ${pet.name} back`} onPress={() => setOpen('back')} tone="danger" /> : <Text size="caption" tone="muted">From {showClock(waiting.backFrom)} on you may bring {pet.name} back.</Text>}
            </>
          )}
          <Button label={`Hand ${pet.name} over`} onPress={() => setOpen('return')} />
        </Box>
      )}
      {trip.next && (
        <Box alert>
          <Strong>{trip.next.name} was asked to come</Strong>
          <Text>{trip.next.vehicle}, {trip.next.plate}</Text>
          <Button icon={Phone} label={`Call ${trip.next.name}`} onPress={() => link(callTo(trip.next!.phone))} tone="soft" />
          <Text>Read this code to them only when {pet.name} is in their crate: {trip.swapCode}</Text>
        </Box>
      )}

      <Box>
        <PetLine pet={pet} />
        <Text>{crateWords(trip)}</Text>
        <Text>{trip.handlingNote || 'The owner wrote no special notes.'}</Text>
        {trip.travelsAlong && <Text>The owner travels along.</Text>}
        {trip.isIntercity && <Text>This trip goes to another city. The owner said that the health papers are there. Ask for them.</Text>}
      </Box>
      <Stop onOpen={link} person={customer} place={trip.pickup} title="Pickup" />
      <Stop onOpen={link} person={trip.receiver} place={trip.drop} title="Drop" />
      {trip.events.length > 0 && (
        <Box>
          {trip.events.map((event) => <Text key={event.at} size="caption" tone="muted">{showClock(event.at)} {event.kind === 'water' ? 'Water break' : `Stopped: ${event.note}`}</Text>)}
        </Box>
      )}
      <Photos photos={[trip.startPhoto, ...trip.handovers.map(({ photo }) => photo), trip.returnPhoto].filter(Boolean)} />
      <Box>
        {trip.lines.map(({ amountPaise, name }) => <Line key={name} name={name} value={rupees(amountPaise)} />)}
        <Line name="Total" strong value={rupees(trip.totalPaise)} />
        <Line name={trip.duePaise > 0 ? 'Still to pay' : 'Payment'} value={trip.duePaise > 0 ? rupees(trip.duePaise) : trip.paymentStatus === 'paid' ? 'Paid' : 'Nothing to pay'} />
      </Box>
      {trip.review && <Box><Strong>{trip.review.rating} of 5 stars</Strong>{trip.review.comment ? <Text>{trip.review.comment}</Text> : null}</Box>}
      {status === 'assigned' && <Link danger label="I cannot come" onPress={() => setOpen('giveBack')} />}
      {(isWithPet || status === 'assigned') && <Button icon={TriangleAlert} label="Report a problem" onPress={() => setOpen('problem')} tone="danger" />}
    </Page>
  )
}

const newId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))

/** What to do after a problem, in this order: call the owner, then a clinic, or another vehicle. */
function Trouble({ trip, isBusy, onOpen, onPhone }: { trip: TripDto; isBusy: boolean; onOpen: (sheet: Open) => void; onPhone: (url: string) => void }) {
  return (
    <Box alert>
      <Strong>1. Call the owner</Strong>
      <Button icon={Phone} label={`Call ${trip.customer.name || 'the owner'}`} onPress={() => onPhone(callTo(trip.customer.phone))} />
      <Strong>{trip.needsVehicle ? '2. Ask for another vehicle' : '2. Is the pet unwell?'}</Strong>
      {trip.needsVehicle && <Button label={trip.next ? 'Ask someone else' : 'Find another vehicle'} onPress={() => onOpen('others')} tone={trip.next ? 'soft' : 'primary'} />}
      <Button label="Open clinics near you" onPress={() => onOpen('clinics')} tone="soft" />
      {trip.status === 'incident' && (
        <>
          <Strong>All is well again?</Strong>
          <Button busy={isBusy} label="Go on with the trip" onPress={() => onOpen('start')} tone="soft" />
        </>
      )}
    </Box>
  )
}

function Stop({ title, person, place, onOpen }: { title: string; person: { name: string; phone: string }; place: TripDto['pickup']; onOpen: (url: string) => void }) {
  return (
    <Box>
      <Strong>{title}: {person.name || 'Customer'}</Strong>
      <Text>{[place.line, place.landmark, `${place.city} ${place.pincode}`].filter(Boolean).join(', ')}</Text>
      {person.phone ? <Button icon={Phone} label={`Call ${person.name || 'the owner'}`} onPress={() => onOpen(callTo(person.phone))} tone="soft" /> : null}
      {place.location && <Button icon={MapPin} label="Show the way" onPress={() => onOpen(wayTo(place.location!))} tone="soft" />}
    </Box>
  )
}

const clinicsSchema = z.array(providerSchema)
function ClinicsSheet({ at, onClose, onOpen }: { at: string; onClose: () => void; onOpen: (url: string) => void }) {
  const load = useCallback(async () => {
    // Without a place of the phone the server takes the last one of the trip.
    const here = await Promise.race([locate().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 5_000))])
    return api(`${at}/clinics${here ? `?latitude=${here.latitude}&longitude=${here.longitude}` : ''}`, clinicsSchema)
  }, [at])
  const { data, error, reload } = useLoad(load)
  return (
    <Sheet onClose={onClose} title="Clinics that are open now">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Text>No clinic with emergency hours is near. Call the owner and our team.</Text>}
      {data?.slice(0, 5).map((clinic) => (
        <Box key={clinic.id}>
          <Strong>{clinic.name}</Strong>
          <Text>{clinic.addressLine}, {clinic.city}{clinic.distanceKm === null ? '' : ` · ${clinic.distanceKm} km`}</Text>
          <Button icon={Phone} label={`Call ${clinic.emergencyPhone}`} onPress={() => onOpen(callTo(clinic.emergencyPhone))} />
          <Button icon={MapPin} label="Show the way" onPress={() => onOpen(wayTo(clinic.location))} tone="soft" />
        </Box>
      ))}
    </Sheet>
  )
}

const othersSchema = z.array(otherVehicleSchema)
function OthersSheet({ asked, at, onClose, onSend }: { asked: string | undefined; at: string; onClose: () => void; onSend: (body: object) => Promise<unknown> }) {
  const load = useCallback(() => api(`${at}/others`, othersSchema), [at])
  const { data, error, reload } = useLoad(load)
  const [busy, run] = useBusy()
  const [problem, setProblem] = useState('')
  const ask = (vehicleId: string) =>
    void run(async () => {
      try {
        await onSend({ vehicleId })
        onClose()
      } catch (e) {
        setProblem(whyOf(e))
      }
    })
  return (
    <Sheet onClose={onClose} title="Another vehicle for pets">
      <Text tone="muted">Our team knows about it and looks too. You keep the pet until the other driver has it in the crate.</Text>
      {asked && <Text>{asked} was asked. When you ask someone else, {asked} no longer has to come.</Text>}
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Text>No other vehicle is free near you now. Our team calls you.</Text>}
      {data?.map((one) => (
        <Box key={one.vehicleId}>
          <Strong>{one.isOwn ? 'Your own vehicle' : one.provider.name}</Strong>
          <Text>{one.vehicle}, {one.plate}{one.isOwn ? '' : ` · ${one.distanceKm} km from you`}</Text>
          {one.isOwn && <Text size="caption" tone="muted">Check its crate, the fresh air and the water first. No code is needed.</Text>}
          <Button busy={busy} label={one.isOwn ? 'The pet is in this vehicle now' : 'Ask this driver'} onPress={() => ask(one.vehicleId)} />
        </Box>
      ))}
      {problem !== '' && <Text tone="danger">{problem}</Text>}
    </Sheet>
  )
}
