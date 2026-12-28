import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { categoryNames } from '@shared/contracts/fitness'
import type { ActivityId, Category } from '@shared/contracts/fitness'
import { batchSchema, groupOf, offerSchema, packageSchema, serviceIds, serviceKinds, serviceNames, skillFor } from '@shared/contracts/fitness/services'
import type { BatchDto, OfferDto, PackageDto, ServiceId } from '@shared/contracts/fitness/services'
import { z } from 'zod'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { CouponField, noDiscount } from './Coupon'
import { dayOf, describeBooking, fullDay, plural, showDay, showTime } from './model'
import { Body, box, Btn, CancelSheet, Failed, Header, icons, Loading, Notice, Photo, Press, SectionHead, Sheet, Skeletons, StatusPill, text, v, Words } from './parts'
import { Caution, PayCard } from './Pay'
import { Resources } from './Slots'
import { useFitness } from './store'

const offersSchema = z.array(offerSchema)
const batchesSchema = z.array(batchSchema)
const isAppointment = (service: ServiceId) => groupOf(service) === 'appointments'

/** The picture of a service is that of its first kind of class. */
const pictureOf = (service: ServiceId): ActivityId => {
  const [kind] = serviceKinds[service]
  if (service === 'gym_membership') return 'gym'
  return isAppointment(service) ? 'trainer' : (kind as ActivityId)
}

/** All 16 services. Each opens the place where it is booked. */
export function Services() {
  const { back, open, picture, reset } = useFitness()
  const go = (id: ServiceId) => {
    const group = groupOf(id)
    if (group === 'membership') open({ name: 'gyms' })
    else if (group === 'courts') open({ name: 'courts' })
    else if (group === 'appointments') open({ name: 'offers', service: id })
    else reset({ id: serviceKinds[id][0] as Category, name: 'classes' })
  }
  return (
    <>
      <Header onBack={back} title="All activities" />
      <Body>
        <View style={styles.grid}>
          {serviceIds.map((id) => (
            <View key={id} style={styles.third}>
              <Press accessibilityLabel={serviceNames[id]} onPress={() => go(id)}>
                <Photo style={styles.tile} uri={picture(pictureOf(id))?.image ?? ''} />
                <Label adjustsFontSizeToFit={false} style={styles.tileName}>{serviceNames[id]}</Label>
              </Press>
            </View>
          ))}
        </View>
        <SectionHead title="More ways to train" />
        <Btn label="Courses with fixed dates" onPress={() => open({ name: 'batches' })} tone="plain" />
        <Btn label="Free trials" onPress={() => open({ name: 'offers' })} tone="plain" />
      </Body>
    </>
  )
}

/* ---------- Offers ---------- */

function OfferCard({ offer, onPress, showsVenue = true }: { offer: OfferDto; onPress: () => void; showsVenue?: boolean }) {
  return (
    <Press accessibilityLabel={`${offer.name}, ${offer.venue.name}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{offer.name}</Label>
          {showsVenue && <Words style={text.small}>{[offer.venue.name, offer.distanceKm === null ? offer.venue.area : `${offer.distanceKm} km`].filter(Boolean).join(' · ')}</Words>}
          <Words style={text.small}>{plural(offer.sessions, 'session')} · use within {plural(offer.validDays, 'day')}</Words>
          {offer.about !== '' && <Words style={text.small}>{offer.about}</Words>}
        </View>
        <Label style={styles.price}>{offer.pricePaise ? rupees(offer.pricePaise) : 'Free'}</Label>
      </View>
    </Press>
  )
}

/** One session goes straight to a trainer and a time. Everything else is bought first and booked afterwards. */
const isSingle = (offer: OfferDto) => offer.sessions === 1 && !offer.isTrial && isAppointment(offer.service)

function useOffers(query: string) {
  const load = useCallback(() => api(`/fitness/offers?${query}`, offersSchema), [query])
  return useLoad(load)
}

/** The packages for one service near the customer, or all free trials. */
export function Offers({ service }: { service: ServiceId | undefined }) {
  const { back, open, place } = useFitness()
  const near = place ? `&latitude=${place.latitude}&longitude=${place.longitude}` : ''
  const { data, error, reload } = useOffers(`${service ? `service=${service}` : 'trial=1'}${near}`)
  const [buying, setBuying] = useState<OfferDto>()
  const choose = (offer: OfferDto) => (isSingle(offer) ? open({ name: 'choose', offer: { id: offer.id, isHome: offer.service === 'home_training', name: offer.name }, service: offer.service, venueId: offer.venue.id }) : setBuying(offer))
  return (
    <>
      <Header onBack={back} title={service ? serviceNames[service] : 'Free trials'} />
      <Body>
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Skeletons height={96} />)}
        {data?.length === 0 && service !== 'personal_training' && <Notice body="Try again soon, or look at the trainers near you." icon={icons.person} title="Nothing found near you" />}
        {data?.map((offer) => <OfferCard key={offer.id} offer={offer} onPress={() => choose(offer)} />)}
        {service && <Btn label="See trainers near you" onPress={() => open({ name: 'trainers' })} tone="plain" />}
      </Body>
      {buying && <OfferSheet offer={buying} onClose={() => setBuying(undefined)} />}
    </>
  )
}

/** What a venue sells besides its plans, on its page. */
export function VenueOffers({ venueId }: { venueId: string }) {
  const { open } = useFitness()
  const { data } = useOffers(`venueId=${venueId}`)
  const [buying, setBuying] = useState<OfferDto>()
  if (!data?.length) return null
  return (
    <>
      <SectionHead icon={icons.coupon} title="Training and packs" />
      {data.map((offer) => (
        <OfferCard
          key={offer.id}
          offer={offer}
          onPress={() => (isSingle(offer) ? open({ name: 'choose', offer: { id: offer.id, isHome: offer.service === 'home_training', name: offer.name }, service: offer.service, venueId }) : setBuying(offer))}
          showsVenue={false}
        />
      ))}
      {buying && <OfferSheet offer={buying} onClose={() => setBuying(undefined)} />}
    </>
  )
}

/** Buys a package, a pack or a trial, or a place in a batch. */
function BuySheet({ title, venueId, pricePaise, path, item, children, onClose }: {
  title: string; venueId: string; pricePaise: number; path: string; item: object; children: ReactNode; onClose: () => void
}) {
  const { open, refresh } = useFitness()
  const [discount, setDiscount] = useState(noDiscount)
  const [isRead, setIsRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newId)
  const total = pricePaise - discount.discountPaise
  const buy = async () => {
    setBusy(true)
    setError('')
    try {
      const { id } = await api(path, packageSchema, { body: { ...item, cautionRead: isRead, coupon: discount.code, expectedTotalPaise: total }, headers: { 'Idempotency-Key': key }, method: 'POST' })
      refresh()
      onClose()
      open({ id, name: 'package' })
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!isRead} label={total ? `Continue, ${rupees(total)}` : 'Get it for free'} onPress={() => void buy()} />} onClose={onClose} title={title}>
      {children}
      {pricePaise > 0 && <CouponField onChange={setDiscount} pricePaise={pricePaise} value={discount} venueId={venueId} />}
      <Caution on={isRead} onChange={setIsRead} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}
const OfferSheet = ({ offer, onClose }: { offer: OfferDto; onClose: () => void }) => (
  <BuySheet item={{ offerId: offer.id }} onClose={onClose} path="/fitness/packages" pricePaise={offer.pricePaise} title={offer.name} venueId={offer.venue.id}>
    <Words>{serviceNames[offer.service]} at {offer.venue.name}</Words>
    <Words>{plural(offer.sessions, 'session')}, to be used within {plural(offer.validDays, 'day')}.</Words>
    {offer.about !== '' && <Words>{offer.about}</Words>}
    <Words style={text.small}>You choose the days after you buy it. Full money back while no session is booked or used.</Words>
  </BuySheet>
)

/** The trainers of one venue, for an offer or a package. */
export const Choose = ({ venueId, service, offer, packageId }: { venueId: string; service: ServiceId; offer?: { id: string; isHome: boolean; name: string } | undefined; packageId?: string | undefined }) => (
  <Resources kind="trainer" needed={skillFor[service]} title="Choose a trainer" use={{ offer, packageId }} venueId={venueId} />
)

/* ---------- Batches ---------- */

const datesOf = ({ dates }: BatchDto) => dates.map(({ startsAt }) => showDay(dayOf(startsAt))).join(', ')
function BatchCard({ batch, onPress }: { batch: BatchDto; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${batch.name}, ${batch.venue.name}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{batch.name}</Label>
          <Words style={text.small}>{batch.venue.name} · {categoryNames[batch.category as Category] ?? ''}</Words>
          <Words style={text.small}>From {showDay(dayOf(batch.startsAt))}, {showTime(batch.startsAt)} · {plural(batch.dates.length, 'date')} · {batch.placesLeft ? `${batch.placesLeft} places left` : 'full'}</Words>
        </View>
        <Label style={styles.price}>{rupees(batch.pricePaise)}</Label>
      </View>
    </Press>
  )
}
function BatchList({ query, isPart = false }: { query: string; isPart?: boolean }) {
  const load = useCallback(() => api(`/fitness/batches?${query}`, batchesSchema), [query])
  const { data, error, reload } = useLoad(load)
  const [joining, setJoining] = useState<BatchDto>()
  if (isPart && !data?.length) return null
  return (
    <>
      {isPart && <SectionHead icon={icons.calendar} title="Courses with fixed dates" />}
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Skeletons height={96} />)}
      {data?.length === 0 && <Notice body="New courses are added often." icon={icons.calendar} title="No courses near you now" />}
      {data?.map((batch) => <BatchCard batch={batch} key={batch.id} onPress={() => setJoining(batch)} />)}
      {joining && (
        <BuySheet item={{ batchId: joining.id }} onClose={() => setJoining(undefined)} path="/fitness/enrolments" pricePaise={joining.pricePaise} title={joining.name} venueId={joining.venue.id}>
          <Words>{joining.venue.name} · with {joining.trainerName}</Words>
          {joining.about !== '' && <Words>{joining.about}</Words>}
          <Words>{showTime(joining.startsAt)} on these {plural(joining.dates.length, 'day')}: {datesOf(joining)}</Words>
          <Words style={text.small}>One payment keeps your place on every date. Full money back until the first date. If a date is cancelled, its share comes back to you.</Words>
        </BuySheet>
      )}
    </>
  )
}
export function Batches() {
  const { back, place } = useFitness()
  return (
    <>
      <Header onBack={back} title="Courses with fixed dates" />
      <Body>
        <BatchList query={place ? `latitude=${place.latitude}&longitude=${place.longitude}` : ''} />
      </Body>
    </>
  )
}
export const VenueBatches = ({ venueId }: { venueId: string }) => <BatchList isPart query={`venueId=${venueId}`} />

/* ---------- What was bought ---------- */

const packageLabel = ({ status, left, batchId }: PackageDto) =>
  status === 'awaiting_payment' ? (['Payment needed', 'live'] as const) : status === 'active' ? ([batchId ? 'Enrolled' : `${left} left`, 'done'] as const) : ([status === 'expired' ? 'Ended' : 'Cancelled', 'off'] as const)

export function PackageCard({ one }: { one: PackageDto }) {
  const { open } = useFitness()
  const [label, tone] = packageLabel(one)
  return (
    <Press accessibilityLabel={`${one.name}, ${label}`} onPress={() => open({ id: one.id, name: 'package' })} style={box.card}>
      <View style={box.row}>
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{one.name}</Label>
          <Words style={text.small}>{one.venue.name} · until {fullDay(one.endDay)}</Words>
        </View>
        <StatusPill label={label} tone={tone} />
      </View>
    </Press>
  )
}

export function PackagePage({ id }: { id: string }) {
  const { back, bookings, open, refresh, reset } = useFitness()
  const load = useCallback(() => api(`/fitness/packages/${id}`, packageSchema), [id])
  const { data: one, error, reload } = useLoad(load, 30_000)
  const batchId = one?.batchId
  const loadBatch = useCallback(async () => (batchId ? api(`/fitness/batches/${batchId}`, batchSchema) : null), [batchId])
  const { data: batch } = useLoad(loadBatch)
  const [isCancelling, setIsCancelling] = useState(false)
  const update = async () => {
    await reload()
    refresh()
  }
  if (!one) {
    return (
      <>
        <Header onBack={back} title="Package" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const [label, tone] = packageLabel(one)
  const mine = (bookings.data ?? []).filter(({ extra }) => extra?.packageId === id)
  const schedule = () => (isAppointment(one.service) ? open({ name: 'choose', packageId: one.id, service: one.service, venueId: one.venue.id }) : reset({ id: serviceKinds[one.service][0] as Category, name: 'classes' }))
  return (
    <>
      <Header onBack={back} title={one.name} />
      <Body>
        <View style={box.card}>
          <View style={box.row}>
            <StatusPill label={label} tone={tone} />
          </View>
          <Words>{serviceNames[one.service]} at {one.venue.name}</Words>
          <Words>{fullDay(one.startDay)} to {fullDay(one.endDay)}</Words>
          {!one.batchId && <Label style={styles.price}>{one.used} of {one.sessions} booked or used</Label>}
          <Words>{one.totalPaise ? rupees(one.totalPaise) : 'Free'}{one.paymentStatus === 'offline' ? ', paid at the venue' : ''}</Words>
          {one.refundPaise > 0 && <Words>{rupees(one.refundPaise)} went back to your Infinity balance.</Words>}
        </View>
        {one.status === 'awaiting_payment' && one.paymentStatus === 'due' && (
          <View style={box.card}>
            <PayCard deadlineAt={one.deadlineAt} id={id} onPaid={update} totalPaise={one.totalPaise} />
          </View>
        )}
        {one.left > 0 && <Btn label="Schedule next" onPress={schedule} />}
        {one.left > 0 && !isAppointment(one.service) && <Words style={text.small}>Choose a class of {one.venue.name} and pay with this pack.</Words>}
        {batch && (
          <>
            <SectionHead title="Your dates" />
            {batch.dates.map((date) => (
              <View key={date.sessionId} style={box.between}>
                <Words>{showDay(dayOf(date.startsAt))}, {showTime(date.startsAt)}</Words>
                {date.status === 'cancelled' && <StatusPill label="Cancelled" tone="off" />}
              </View>
            ))}
          </>
        )}
        {mine.length > 0 && <SectionHead title="Sessions" />}
        {mine.map((booking) => (
          <Press accessibilityLabel={booking.session?.name} key={booking.id} onPress={() => open({ id: booking.id, name: 'booking' })} style={box.card}>
            <Label adjustsFontSizeToFit={false} style={text.strong}>{booking.session?.name}</Label>
            <Words style={text.small}>{showDay(dayOf(booking.startsAt))}, {showTime(booking.startsAt)} · {describeBooking(booking).label}</Words>
          </Press>
        ))}
        {['paid', 'offline'].includes(one.paymentStatus) && <Btn label="Receipt" onPress={() => open({ id, name: 'receipt' })} tone="plain" />}
        <Btn label="Open the venue" onPress={() => open({ id: one.venue.id, name: 'venue' })} tone="plain" />
        {one.canCancel && <Btn label="Cancel" onPress={() => setIsCancelling(true)} tone="danger" />}
        {one.canCancel && one.cancelRefundPaise > 0 && <Words style={text.small}>{rupees(one.cancelRefundPaise)} goes back to your Infinity balance.</Words>}
      </Body>
      {isCancelling && (
        <CancelSheet
          label="Cancel"
          onCancel={async (reason) => {
            await api(`/fitness/packages/${id}/cancel`, packageSchema, { body: { reason }, method: 'POST' })
            await update()
          }}
          onClose={() => setIsCancelling(false)}
          reasons={['My plans changed', 'I am not well', 'I found something else', 'Another reason']}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 14 },
  third: { paddingHorizontal: 5, width: '33.33%' },
  tile: { aspectRatio: 1.15, borderRadius: 18, width: '100%' },
  tileName: { color: v.text, fontSize: 12, fontWeight: '600', marginTop: 6, textAlign: 'center' },
  price: { color: v.dark, fontSize: 16, fontWeight: '800' },
})
