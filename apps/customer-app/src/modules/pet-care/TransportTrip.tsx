import { useCallback, useState } from 'react'
import { Linking, Share, StyleSheet, View } from 'react-native'
import { liveTripSchema, tripSchema } from '@shared/contracts/pet-care/transport'
import type { TripDto } from '@shared/contracts/pet-care/transport'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { TransportMap } from './TransportMap'
import { eventWords, sizeWords, tripSteps, tripWords, waitWords } from './TransportWords'
import { showClock, showTime, walkStep } from './model'
import { Body, Btn, CancelSheet, Failed, Header, Line, Loading, Photo, Photos, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet, cancelReasons } from './sheets'

const call = (phone: string) => void Linking.openURL(`tel:+91${phone.replace(/^\+91/, '')}`).catch(() => undefined)
const isLive = ({ status }: TripDto) => status === 'in_progress' || status === 'incident'

type Props = { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onAgain: () => void }
/** One trip: the search, the codes, the map while it goes on, and the summary. */
export function Trip({ id, user, onBack, onChanged, onAgain }: Props) {
  const path = `/pet-care/trips/${id}`
  const load = useCallback(() => api(path, tripSchema), [path])
  const { data: trip, error, reload } = useLoad(load, 10_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'review' | 'problem'>()
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  if (!trip) return <><Header onBack={onBack} title="Trip" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { driver, drop, pet, pickup, status, vehicle, waiting } = trip
  const step = walkStep(status)
  return (
    <>
      <Header onBack={onBack} title={`Trip for ${pet.name}`} />
      <Body>
        {isLive(trip) && pickup.location && drop.location && <Live from={pickup.location} path={path} to={drop.location} />}
        {status === 'incident' && driver && (
          <View style={styles.danger}>
            <Words style={text.strong}>{trip.needsVehicle ? 'The vehicle cannot go on' : 'The driver reported a problem'}</Words>
            <Words>{trip.needsVehicle ? `Our team looks for another vehicle for ${pet.name}. Please call the driver.` : 'Please call the driver now. Our team knows about it too.'}</Words>
          </View>
        )}
        {trip.next && (
          <View style={box.card}>
            <Words style={text.strong}>{trip.next.name} takes {pet.name} over</Words>
            <Words>{trip.next.vehicle}, {trip.next.plate}. This vehicle is checked for pets too.</Words>
          </View>
        )}
        {trip.isBack && status !== 'returned' && <View style={styles.danger}><Words style={text.strong}>Nobody was at the drop</Words><Words>The driver brings {pet.name} back to the pickup. Please be there.</Words></View>}
        {waiting && (
          <View style={box.card}>
            <Words style={text.strong}>The driver is at the {waiting.place}</Words>
            <Words>Since {showClock(waiting.since)}. Waiting is free until {showClock(waiting.freeUntil)}.{waiting.paise > 0 ? ` It costs ${rupees(waiting.paise)} so far.` : ''}</Words>
            {waiting.backFrom && <Words>From {showClock(waiting.backFrom)} on the driver may bring {pet.name} back.</Words>}
          </View>
        )}
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{trip.isPlanned ? showTime(trip.startsAt) : 'As soon as possible'}</Words>
            <StatusPill label={tripWords[status].label} tone={tripWords[status].tone} />
          </View>
          {trip.searchUntil && <Words>We ask drivers near you until {showTime(trip.searchUntil)}. If nobody is free, it ends by itself and costs nothing.</Words>}
          {status === 'assigned' && trip.isLate && <Words style={text.error}>The driver is late. Call them, or cancel for free.</Words>}
          {trip.cancelReason !== '' && <Words>{trip.cancelReason}</Words>}
          {step >= 0 ? <Timeline names={tripSteps} step={step} /> : <Btn label="Ask again" onPress={onAgain} />}
        </View>
        {trip.startCode && <Code about="Tell it only when the driver stands in front of you and has checked the crate." code={trip.startCode} title={`Read this to the driver when they take ${pet.name}`} />}
        {trip.returnCode && (
          <Code
            about={trip.isBack ? `Tell it only when you have ${pet.name} back.` : `Whoever receives ${pet.name} reads it to the driver. Send it only to that person.`}
            code={trip.returnCode}
            title={trip.isBack ? 'Your new code for the way back' : `Code for ${trip.receiver.name}`}
          >
            {!trip.isBack && (
              <Btn label="Send the code" onPress={() => void Share.share({ message: `${pet.name} is coming to you. Read the code ${trip.returnCode} to the driver only when you have ${pet.name}.` }).catch(() => undefined)} tone="plain" />
            )}
          </Code>
        )}
        {driver && (
          <View style={box.card}>
            <View style={box.row}>
              <Photo icon={icons.person} style={styles.face} uri={driver.image} />
              <View style={box.fill}>
                <Words style={text.strong}>{driver.name}</Words>
                {driver.ratingCount > 0 ? <Words>{driver.rating} stars from {driver.ratingCount} ratings</Words> : <Words>New driver, checked by our team</Words>}
                {vehicle && <Words>{vehicle.name}, {vehicle.plate}{vehicle.hasAc ? ', with AC' : ''}</Words>}
              </View>
            </View>
            {step < 4 && <Btn icon={icons.phone} label="Call the driver" onPress={() => call(driver.phone)} tone="plain" />}
          </View>
        )}
        <View style={box.card}>
          <Line name="Pickup" value={pickup.label || pickup.city} />
          <Words>{[pickup.line, pickup.city].filter(Boolean).join(', ')}</Words>
          <Line name="Drop" value={drop.label || drop.city} />
          <Words>{[drop.line, drop.city].filter(Boolean).join(', ')}</Words>
          <Line name="Received by" value={trip.receiver.name} />
          <Line name={trip.isOwnCarrier ? 'Your carrier' : 'Crate'} value={sizeWords[trip.crateSize]} />
          {trip.travelsAlong && <Words>You travel along.</Words>}
          {trip.handlingNote !== '' && <Words>{trip.handlingNote}</Words>}
          {step >= 0 && step < 4 && <Words style={text.small}>If nobody is there, the driver waits {waitWords(trip.ifAbsent.waitMinutes)}{trip.ifAbsent.contact ? `, calls ${trip.ifAbsent.contact.name},` : ''} and then brings {pet.name} back.</Words>}
        </View>
        {(trip.receivedAt || trip.events.length > 0) && (
          <View style={box.card}>
            {trip.receivedAt && <Line name="Crate and air checked, pet taken" value={showClock(trip.receivedAt)} />}
            {trip.events.map((event) => <Line key={event.at} name={`${eventWords[event.kind]}${event.note && `: ${event.note}`}`} value={showClock(event.at)} />)}
            {trip.handovers.map((one) => <Line key={one.at} name={`${one.to} took over`} value={showClock(one.at)} />)}
            {trip.returnedAt && <Line name={trip.isBack ? 'Back with you' : 'Handed over'} value={showClock(trip.returnedAt)} />}
            {status === 'returned' && trip.drivenMeters > 0 && <Line name="Driven" value={`${(trip.drivenMeters / 1000).toFixed(1)} km`} />}
            {trip.returnNote !== '' && <Words>{trip.returnNote}</Words>}
          </View>
        )}
        <Photos photos={[trip.startPhoto, ...trip.handovers.map(({ photo }) => photo), trip.returnPhoto].filter(Boolean)} />
        <View style={box.card}>
          {trip.lines.map(({ amountPaise, name }) => <Line key={name} name={name} value={rupees(amountPaise)} />)}
          <MoneyLines money={trip} />
          {trip.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(trip.duePaise)}`} onPress={() => setSheet('pay')} />}
          {trip.canPayOnline && <Words style={text.small}>Or pay the driver in cash.</Words>}
        </View>
        {status === 'returned' && (trip.review ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={trip.review.rating} />{trip.review.comment !== '' && <Words>{trip.review.comment}</Words>}</View> : <Btn icon={icons.star} label="Rate this trip" onPress={() => setSheet('review')} />)}
        {status === 'returned' && <Btn label="Ask for another trip" onPress={onAgain} tone="plain" />}
        {trip.canCancel && <CancelNote paidPaise={trip.paidOnlinePaise + trip.paidCashPaise} refundPaise={trip.cancelRefundPaise} />}
        {trip.canCancel && <Btn label="Cancel this trip" onPress={() => setSheet('cancel')} tone="danger" />}
        {driver && <View style={styles.middle}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={trip.duePaise} onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel trip" onCancel={async (reason) => {
          await api(`${path}/cancel`, tripSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
      {sheet === 'review' && <ReviewSheet name={driver?.name ?? 'the trip'} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
    </>
  )
}

function Code({ about, children, code, title }: { about: string; children?: React.ReactNode; code: string; title: string }) {
  return (
    <View style={styles.code}>
      <Words>{title}</Words>
      <Words style={styles.digits}>{code}</Words>
      <Words style={text.small}>{about}</Words>
      {children}
    </View>
  )
}

type Place = { latitude: number; longitude: number }
/** The map. It is asked for only while the trip goes on, and the server answers only then. */
function Live({ from, path, to }: { from: Place; path: string; to: Place }) {
  const load = useCallback(() => api(`${path}/live`, liveTripSchema), [path])
  const { data: live, error } = useLoad(load, 10_000)
  return (
    <>
      <TransportMap from={from} pet={live?.location ?? null} route={live?.route ?? []} to={to} />
      {error && !live ? <Words style={text.error}>{error}</Words> : null}
      {live?.isLost ? (
        <View style={styles.danger}>
          <Words style={text.strong}>We lost the phone of the driver</Words>
          <Words>{live.locatedAt ? `The last place is from ${showClock(live.locatedAt)}.` : 'No place has come in yet.'} The battery or the network may be gone. Call the driver, or report a problem below.</Words>
        </View>
      ) : (
        live && !live.location && <Words>The map moves as soon as the phone of the driver sends its place.</Words>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  code: { alignItems: 'center', backgroundColor: k.tint, borderRadius: 22, gap: 6, padding: 16 },
  danger: { backgroundColor: k.dangerTint, borderRadius: 18, gap: 4, padding: 14 },
  digits: { color: k.dark, fontSize: 34, fontWeight: '800', letterSpacing: 8, lineHeight: 42 },
  face: { borderRadius: 26, height: 52, width: 52 },
  middle: { alignItems: 'center' },
})
