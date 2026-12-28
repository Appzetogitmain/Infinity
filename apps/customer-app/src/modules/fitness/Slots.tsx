import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { bookingSchema, FREE_CANCEL_HOURS } from '@shared/contracts/fitness'
import { resourceSchema, SLOT_DAYS, slotSchema, sports, skills } from '@shared/contracts/fitness/resources'
import type { ResourceDto, ResourceKind, SlotDto } from '@shared/contracts/fitness/resources'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { LearnerFields, noLearner, readLearner } from './Learner'
import { dayOf, daysFrom, guestProblem, plural, showDay, showTime, today } from './model'
import { Body, box, Btn, Chip, Chips, Failed, Field, Header, icons, Loading, Notice, Photo, Press, Sheet, Skeletons, StatusPill, Stepper, text, v, Words } from './parts'
import { Caution } from './Pay'
import { useFitness } from './store'

const listSchema = z.array(resourceSchema)
const slotsSchema = z.array(slotSchema)
const priceOf = ({ pricePaise, slotMinutes }: ResourceDto) => `${rupees(pricePaise)} / ${slotMinutes === 60 ? 'hour' : `${slotMinutes} min`}`

/** Trainers, or courts and grounds, near the customer. */
export function Resources({ kind }: { kind: ResourceKind }) {
  const { back, place } = useFitness()
  const [skill, setSkill] = useState('')
  const near = place ? `&latitude=${place.latitude}&longitude=${place.longitude}` : ''
  const path = `/fitness/resources?kind=${kind}${skill ? `&skill=${encodeURIComponent(skill)}` : ''}${near}`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, isLoading, reload } = useLoad(load, 0, path)
  return (
    <>
      <Header onBack={back} title={kind === 'trainer' ? 'Trainers' : 'Courts and grounds'} />
      <Body>
        <Chips>
          <Chip label="All" on={!skill} onPress={() => setSkill('')} />
          {(kind === 'trainer' ? skills : sports).map((one) => <Chip key={one} label={one} on={one === skill} onPress={() => setSkill(one)} />)}
        </Chips>
        {isLoading ? (
          <Skeletons height={96} />
        ) : error && !data ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : data?.length ? (
          data.map((one) => <ResourceCard key={one.id} resource={one} />)
        ) : (
          <Notice body="Try another choice." icon={kind === 'trainer' ? icons.person : icons.calendar} title={kind === 'trainer' ? 'No trainers found here' : 'No courts found here'} />
        )}
      </Body>
    </>
  )
}

export function ResourceCard({ resource, showsVenue = true }: { resource: ResourceDto; showsVenue?: boolean }) {
  const { open } = useFitness()
  const { venue, distanceKm } = resource
  return (
    <Press accessibilityLabel={resource.name} onPress={() => open({ id: resource.id, name: 'slots' })} style={box.card}>
      <View style={box.row}>
        <Photo icon={resource.kind === 'trainer' ? icons.person : icons.calendar} style={styles.thumb} uri={resource.image} />
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{resource.name}</Label>
          {showsVenue && <Words style={text.small}>{[venue.name, distanceKm === null ? '' : `${distanceKm} km`].filter(Boolean).join(' · ')}</Words>}
          <Words style={text.small}>{resource.skills.join(', ')}</Words>
          <Label style={styles.price}>{priceOf(resource)}</Label>
        </View>
      </View>
      {resource.kind === 'trainer' && resource.childSafe && (
        <View style={box.row}>
          <StatusPill label="Approved for children" tone="done" />
        </View>
      )}
    </Press>
  )
}

/** One court or trainer: the days, and the hours that are free. */
export function Slots({ id }: { id: string }) {
  const { back, open } = useFitness()
  const [days] = useState(() => daysFrom(today(), SLOT_DAYS))
  const [day, setDay] = useState(days[0]!)
  const [slot, setSlot] = useState<SlotDto>()
  const loadOne = useCallback(() => api(`/fitness/resources/${id}`, resourceSchema), [id])
  const { data: resource, error, reload } = useLoad(loadOne)
  const loadSlots = useCallback(() => api(`/fitness/resources/${id}/slots?day=${day}`, slotsSchema), [id, day])
  const hours = useLoad(loadSlots, 20_000)
  if (!resource) {
    return (
      <>
        <Header onBack={back} title="Book" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const ahead = hours.data?.filter(({ startsAt }) => new Date(startsAt) > new Date()) ?? []
  return (
    <>
      <Header onBack={back} title={resource.name} />
      <Body>
        {resource.image !== '' && <Photo style={styles.photo} uri={resource.image} />}
        <View style={styles.block}>
          <Label style={styles.price}>{priceOf(resource)}{resource.peakPricePaise ? ` · peak ${rupees(resource.peakPricePaise)}` : ''}</Label>
          <Words>{resource.skills.join(', ')}</Words>
          {resource.about !== '' && <Words>{resource.about}</Words>}
          <Words>{resource.capacity > 1 ? `Up to ${resource.capacity} people` : 'One person'}</Words>
        </View>
        <Press accessibilityLabel={`Open ${resource.venue.name}`} onPress={() => open({ id: resource.venue.id, name: 'venue' })} style={box.card}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{resource.venue.name}</Label>
          <Words style={text.small}>{[resource.venue.area, resource.venue.city].filter(Boolean).join(', ')}</Words>
        </Press>
        <Chips>
          {days.map((one) => <Chip key={one} label={showDay(one)} on={one === day} onPress={() => setDay(one)} />)}
        </Chips>
        {hours.isLoading ? (
          <Skeletons count={1} height={160} />
        ) : hours.error && !hours.data ? (
          <Failed error={hours.error} onRetry={() => void hours.reload()} />
        ) : ahead.length ? (
          <View style={styles.grid}>
            {ahead.map((one) => (
              <View key={one.startsAt} style={styles.third}>
                <Press
                  accessibilityLabel={`${showTime(one.startsAt)}, ${one.isFree ? rupees(one.pricePaise) : 'taken'}`}
                  accessibilityState={{ disabled: !one.isFree }}
                  disabled={!one.isFree}
                  onPress={() => setSlot(one)}
                  style={[styles.slot, !one.isFree && styles.taken]}
                >
                  <Label style={[styles.clock, !one.isFree && styles.muted]}>{showTime(one.startsAt)}</Label>
                  <Label style={text.small}>{one.isFree ? `${rupees(one.pricePaise)}${one.isPeak ? ' peak' : ''}` : 'Taken'}</Label>
                </Press>
              </View>
            ))}
          </View>
        ) : (
          <Notice body="Try another day." icon={icons.clock} title="Nothing left on this day" />
        )}
      </Body>
      {slot && (
        <SlotSheet
          onClose={() => {
            setSlot(undefined)
            void hours.reload()
          }}
          resource={resource}
          slot={slot}
        />
      )}
    </>
  )
}

function SlotSheet({ resource, slot, onClose }: { resource: ResourceDto; slot: SlotDto; onClose: () => void }) {
  const { open, refresh, user } = useFitness()
  const [guests, setGuests] = useState<string[]>([])
  const [form, setForm] = useState(() => noLearner(user))
  const [isRead, setIsRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newId)
  const isTrainer = resource.kind === 'trainer'
  const book = async () => {
    const { learner, problem } = isTrainer ? readLearner(form) : {}
    const wrong = problem ?? guestProblem(guests)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError('')
    try {
      const booking = await api('/fitness/slot-bookings', bookingSchema, {
        body: { cautionRead: isRead, expectedTotalPaise: slot.pricePaise, guests, learner, resourceId: resource.id, startsAt: slot.startsAt },
        headers: { 'Idempotency-Key': key },
        method: 'POST',
      })
      refresh()
      onClose()
      open({ id: booking.id, name: 'booking' })
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!isRead} label={`Book for ${rupees(slot.pricePaise)}`} onPress={() => void book()} />} onClose={onClose} title={resource.name}>
      <Words>{showDay(dayOf(slot.startsAt))}, {showTime(slot.startsAt)} · {resource.slotMinutes} min</Words>
      <Words>{resource.venue.name}, {resource.venue.area || resource.venue.city}</Words>
      {isTrainer && <LearnerFields form={form} onChange={setForm} />}
      {resource.capacity > 1 && !form.isOn && (
        <>
          <View style={box.between}>
            <View style={box.fill}>
              <Label style={text.strong}>Who comes with you</Label>
              <Words style={text.small}>The price stays the same. Up to {plural(resource.capacity - 1, 'guest')}.</Words>
            </View>
            <Stepper name="guest" onStep={(by) => setGuests((now) => (by < 0 ? now.slice(0, -1) : now.length < resource.capacity - 1 ? [...now, ''] : now))} quantity={guests.length} />
          </View>
          {guests.map((name, i) => (
            <Field key={i} label={`Name of guest ${i + 1}`} maxLength={80} onChangeText={(next) => setGuests((now) => now.map((old, at) => (at === i ? next : old)))} value={name} />
          ))}
        </>
      )}
      <Words style={text.small}>Free to cancel until {FREE_CANCEL_HOURS} hours before. The money goes to your Infinity balance. Later than that nothing is given back.</Words>
      <Caution on={isRead} onChange={setIsRead} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

/** The trainers and courts of one venue, on its page. */
export function VenueResources({ venueId, kind }: { venueId: string; kind: ResourceKind }) {
  const load = useCallback(() => api(`/fitness/resources?kind=${kind}&venueId=${venueId}`, listSchema), [kind, venueId])
  const { data } = useLoad(load)
  if (!data?.length) return null
  return (
    <View style={styles.list}>
      <Label accessibilityRole="header" style={styles.head}>{kind === 'trainer' ? 'Trainers' : 'Courts and grounds'}</Label>
      {data.map((one) => <ResourceCard key={one.id} resource={one} showsVenue={false} />)}
    </View>
  )
}

const styles = StyleSheet.create({
  thumb: { borderRadius: 16, height: 76, width: 84 },
  photo: { borderRadius: 22, height: 180, width: '100%' },
  block: { gap: 4 },
  price: { color: v.dark, fontSize: 15, fontWeight: '800' },
  list: { gap: 10 },
  head: { color: v.text, fontSize: 18, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 },
  third: { paddingHorizontal: 4, width: '33.33%' },
  slot: { alignItems: 'center', backgroundColor: v.tint, borderRadius: 14, gap: 2, paddingVertical: 10 },
  taken: { backgroundColor: v.chip },
  clock: { color: v.dark, fontSize: 14, fontWeight: '800' },
  muted: { color: v.muted, textDecorationLine: 'line-through' },
})
