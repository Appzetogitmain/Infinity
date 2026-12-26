import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { bookingSchema, DAYS_AHEAD, membershipQuoteSchema, membershipSchema, reviewSchema, venuePageSchema, venueTypeNames } from '@shared/contracts/fitness'
import type { PlanDto, VenueDto } from '@shared/contracts/fitness'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { Timetable } from './Classes'
import { daysFrom, fullDay, plural, showDay, today } from './model'
import { Body, box, Btn, Chip, Chips, Failed, Header, icons, Loading, Notice, Photo, Press, SectionHead, Sheet, Stars, StatusPill, text, v, Words } from './parts'
import { Caution } from './Pay'
import { VenueResources } from './Slots'
import { useFitness } from './store'

const reviewsSchema = z.array(reviewSchema)

/** One gym or studio: what it offers, its plans, day pass, classes and ratings. */
export function Venue({ id }: { id: string }) {
  const { back } = useFitness()
  const load = useCallback(() => api(`/fitness/venues/${id}`, venuePageSchema), [id])
  const { data, error, reload } = useLoad(load, 0, `fitness:venue:${id}`)
  const [buying, setBuying] = useState<PlanDto | 'day-pass'>()
  if (!data) {
    return (
      <>
        <Header onBack={back} title="Fitness" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const { venue, plans } = data
  const { latitude, longitude } = venue.location
  return (
    <>
      <Header onBack={back} title={venue.name} />
      <Body>
        <Photo style={styles.photo} uri={venue.image} />
        <View style={styles.block}>
          <View style={box.between}>
            <Label style={text.strong}>{venueTypeNames[venue.venueType]}</Label>
            {venue.ratingCount > 0 && <Words>{venue.rating.toFixed(1)} from {plural(venue.ratingCount, 'rating')}</Words>}
          </View>
          <Words>{[venue.addressLine, venue.area, venue.city].filter(Boolean).join(', ')}</Words>
          <Words>{venue.openTime ? `Open ${venue.openTime} to ${venue.closeTime}` : 'Always open'}</Words>
          {venue.about !== '' && <Words>{venue.about}</Words>}
        </View>
        <Chips>
          <Chip icon={icons.pin} label="Directions" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`).catch(() => {})} />
          <Chip icon={icons.phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${venue.phone}`).catch(() => {})} />
        </Chips>
        {venue.facilities.length > 0 && <Words>{venue.facilities.join(' · ')}</Words>}

        {(plans.length > 0 || venue.dayPassPaise > 0) && <SectionHead icon={icons.coupon} title="Memberships and day pass" />}
        {venue.dayPassPaise > 0 && (
          <Press accessibilityLabel="Buy a day pass" onPress={() => setBuying('day-pass')} style={box.card}>
            <View style={box.between}>
              <View style={box.fill}>
                <Label style={text.strong}>Day pass</Label>
                <Words style={text.small}>One entry on the day you choose</Words>
              </View>
              <Label style={styles.price}>{rupees(venue.dayPassPaise)}</Label>
            </View>
          </Press>
        )}
        {plans.map((plan) => (
          <Press accessibilityLabel={`Buy ${plan.name}`} key={plan.id} onPress={() => setBuying(plan)} style={box.card}>
            <View style={box.between}>
              <View style={box.fill}>
                <Label adjustsFontSizeToFit={false} style={text.strong}>{plan.name}</Label>
                <Words style={text.small}>
                  {[plural(plan.months, 'month'), plan.freezeDays ? `${plural(plan.freezeDays, 'freeze day')}` : ''].filter(Boolean).join(' · ')}
                </Words>
              </View>
              <Label style={styles.price}>{rupees(plan.pricePaise)}</Label>
            </View>
            {plan.includesClasses && (
              <View style={box.row}>
                <StatusPill label="Classes included" tone="done" />
              </View>
            )}
          </Press>
        ))}

        <VenueResources kind="space" venueId={venue.id} />
        <VenueResources kind="trainer" venueId={venue.id} />
        <SectionHead icon={icons.clock} title="Classes here" />
        <Timetable query={`&venueId=${venue.id}`} />
        <Reviews id={venue.id} />
      </Body>
      {buying === 'day-pass' ? (
        <DayPassSheet onClose={() => setBuying(undefined)} venue={venue} />
      ) : (
        buying && <PlanSheet onClose={() => setBuying(undefined)} plan={buying} />
      )}
    </>
  )
}

function Reviews({ id }: { id: string }) {
  const load = useCallback(() => api(`/fitness/venues/${id}/reviews`, reviewsSchema), [id])
  const { data } = useLoad(load)
  if (!data?.length) return null
  return (
    <>
      <SectionHead icon={icons.star} title="Ratings" />
      {data.slice(0, 10).map((review) => (
        <View key={`${review.createdAt}-${review.customerName}`} style={box.card}>
          <View style={box.between}>
            <Label style={text.strong}>{review.customerName}</Label>
            <Stars value={review.rating} />
          </View>
          {review.comment !== '' && <Words>{review.comment}</Words>}
        </View>
      ))}
    </>
  )
}

function DayPassSheet({ venue, onClose }: { venue: VenueDto; onClose: () => void }) {
  const { open, refresh } = useFitness()
  const [days] = useState(() => daysFrom(today(), DAYS_AHEAD))
  const [day, setDay] = useState(days[0]!)
  const [isRead, setIsRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newId)
  const buy = async () => {
    setBusy(true)
    setError('')
    try {
      const { id } = await api('/fitness/day-passes', bookingSchema, {
        body: { cautionRead: isRead, day, expectedTotalPaise: venue.dayPassPaise, venueId: venue.id }, headers: { 'Idempotency-Key': key }, method: 'POST',
      })
      refresh()
      onClose()
      open({ id, name: 'booking' })
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!isRead} label={`Continue, ${rupees(venue.dayPassPaise)}`} onPress={() => void buy()} />} onClose={onClose} title="Day pass">
      <Words>One entry at {venue.name}. Choose the day.</Words>
      <Chips>
        {days.map((one) => (
          <Chip key={one} label={showDay(one)} on={one === day} onPress={() => setDay(one)} />
        ))}
      </Chips>
      <Words style={text.small}>Free to cancel until 8 pm on the day before. A pass for today cannot be given back once it is paid.</Words>
      <Caution on={isRead} onChange={setIsRead} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

/**
 * Buys a plan. With `from` it is a renewal, which starts right after the membership before it. With `upgradeFrom` it takes the
 * place of that membership today, and what is unused of it lowers the price.
 */
export function PlanSheet({ plan, from, upgradeFrom, onClose }: { plan: Pick<PlanDto, 'id' | 'name' | 'refundUnused' | 'freezeDays'>; from?: string; upgradeFrom?: string; onClose: () => void }) {
  const { open, refresh } = useFitness()
  const [days] = useState(() => (from ? [from] : daysFrom(today(), DAYS_AHEAD)))
  const [startDay, setStartDay] = useState(days[0]!)
  const load = useCallback(() => api(`/fitness/memberships/quote?planId=${plan.id}&startDay=${startDay}${upgradeFrom ? `&upgradeFrom=${upgradeFrom}` : ''}`, membershipQuoteSchema), [plan.id, startDay, upgradeFrom])
  const { data: quote, error: failed, isLoading } = useLoad(load)
  const [isRead, setIsRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newId)
  const buy = async () => {
    if (!quote) return
    setBusy(true)
    setError('')
    try {
      const { id } = await api('/fitness/memberships', membershipSchema, {
        body: { cautionRead: isRead, expectedTotalPaise: quote.totalPaise, planId: plan.id, startDay, upgradeFrom }, headers: { 'Idempotency-Key': key }, method: 'POST',
      })
      refresh()
      onClose()
      open({ id, name: 'membership' })
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  const line = (label: string, value: string) => (
    <View style={box.between}>
      <Words>{label}</Words>
      <Label style={text.strong}>{value}</Label>
    </View>
  )
  return (
    <Sheet
      footer={<Btn busy={busy} disabled={!isRead || !quote || isLoading} label={quote ? `Continue, ${rupees(quote.totalPaise)}` : 'Continue'} onPress={() => void buy()} />}
      onClose={onClose}
      title={upgradeFrom ? `Upgrade to ${plan.name}` : from ? `Renew ${plan.name}` : plan.name}
    >
      {!from && (
        <>
          <Label style={text.strong}>Starts on</Label>
          <Chips>
            {days.map((one) => (
              <Chip key={one} label={showDay(one)} on={one === startDay} onPress={() => setStartDay(one)} />
            ))}
          </Chips>
        </>
      )}
      {quote ? (
        <>
          {line('Valid', `${fullDay(quote.startDay)} to ${fullDay(quote.endDay)}`)}
          {line('Plan', rupees(quote.pricePaise))}
          {quote.joiningFeePaise > 0 && line('Joining fee', rupees(quote.joiningFeePaise))}
          {quote.creditPaise > 0 && line('Unused value of your membership', `− ${rupees(quote.creditPaise)}`)}
          {line('To pay', rupees(quote.totalPaise))}
        </>
      ) : failed ? (
        <Notice body={from && !upgradeFrom ? 'This plan may no longer be sold. Open the gym to see its plans.' : failed} title="Could not load the price" />
      ) : (
        <Loading />
      )}
      <Words style={text.small}>
        {plan.refundUnused
          ? 'You can stop at any time. The unused days go to your Infinity balance, without the joining fee.'
          : 'Free to cancel before the first day. After that nothing is given back.'}
        {plan.freezeDays ? ` You can freeze it for ${plural(plan.freezeDays, 'day')} in total.` : ''}
      </Words>
      <Caution on={isRead} onChange={setIsRead} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  photo: { borderRadius: 22, height: 190, width: '100%' },
  block: { gap: 4 },
  price: { color: v.dark, fontSize: 16, fontWeight: '800' },
})
