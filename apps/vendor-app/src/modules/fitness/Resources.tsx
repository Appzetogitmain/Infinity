import { useCallback, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { closeSchema, ownedResourceSchema, resourceDaySchema, resourceInputSchema, skills, sports, weekdayNames } from '@shared/contracts/fitness/resources'
import type { OwnedResourceDto, ResourceKind } from '@shared/contracts/fitness/resources'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { CalendarDays, Plus, UserRound } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Strong, Tag, Text, Thumb, Toggle, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { describeBooking, inForm, nextDays, rupees, showDay, showTime, toCount, toPaise, toTime } from './model'

const listSchema = z.array(ownedResourceSchema)
/** The courts and trainers of a venue. Also used by the form of a class. */
export function useResources(venueId: string) {
  const load = useCallback(() => api(`/fitness/partner/venues/${venueId}/resources`, listSchema), [venueId])
  return useLoad(load)
}
const stateOf = ({ approvalStatus, isActive }: OwnedResourceDto) =>
  approvalStatus === 'pending' ? (['Waits for approval', 'warning'] as const)
    : approvalStatus === 'rejected' ? (['Not approved', 'danger'] as const)
      : isActive ? (['Can be booked', 'success'] as const) : (['Switched off', 'neutral'] as const)

export function ResourcesPage({ venue, onBack }: { venue: OwnedVenueDto; onBack: () => void }) {
  const { data, error, reload } = useResources(venue.id)
  const [open, setOpen] = useState<{ form: ResourceKind; one?: OwnedResourceDto } | { day: OwnedResourceDto }>()
  const close = () => {
    setOpen(undefined)
    void reload()
  }
  if (open && 'form' in open) return <ResourceForm all={data ?? []} kind={open.form} onBack={() => setOpen(undefined)} onDone={close} one={open.one} venue={venue} />
  if (open) return <DayPage onBack={close} onEdit={() => setOpen({ form: open.day.kind, one: open.day })} one={open.day} venue={venue} />
  const group = (kind: ResourceKind) => data?.filter((one) => one.kind === kind) ?? []
  const card = (one: OwnedResourceDto) => {
    const [label, tone] = stateOf(one)
    return (
      <Box key={one.id} onPress={() => setOpen({ day: one })}>
        <Row>
          <Thumb icon={one.kind === 'trainer' ? UserRound : CalendarDays} image={one.image && photoUrl(one.image)} size={52} />
          <Fill>
            <Strong>{one.name}</Strong>
            <Text size="caption" tone="muted">{one.skills.join(', ')} · {rupees(one.pricePaise)} for {one.slotMinutes} min</Text>
          </Fill>
          <Tag label={label} tone={tone} />
        </Row>
        {one.rejectionReason !== '' && <Text size="caption" tone="danger">{one.rejectionReason}</Text>}
        {one.childSafe && <Text size="caption" tone="success">Approved to teach children</Text>}
      </Box>
    )
  }
  return (
    <Page onBack={onBack} onRefresh={reload} title="Courts and trainers">
      <Text tone="muted">Customers book these by the hour. A class can also use a trainer and a court, and then nobody else can book them at that time.</Text>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && (
        <>
          <Heading>Courts, grounds and pools</Heading>
          {group('space').map(card)}
          <Button icon={Plus} label="Add a court, ground or pool" onPress={() => setOpen({ form: 'space' })} />
          <Heading>Trainers and coaches</Heading>
          {group('trainer').map(card)}
          <Button icon={Plus} label="Add a trainer" onPress={() => setOpen({ form: 'trainer' })} />
        </>
      )}
    </Page>
  )
}

function ResourceForm({ venue, kind, one, all, onBack, onDone }: {
  venue: OwnedVenueDto
  kind: ResourceKind
  one: OwnedResourceDto | undefined
  all: OwnedResourceDto[]
  onBack: () => void
  onDone: () => void
}) {
  const isTrainer = kind === 'trainer'
  const [values, setValues] = useState({
    about: one?.about ?? '', capacity: String(one?.capacity ?? (isTrainer ? 1 : 4)), certificate: one?.certificate ?? '', closeTime: one?.closeTime ?? (venue.closeTime || '22:00'),
    gapMinutes: String(one?.gapMinutes ?? 0), image: one?.image ?? '', name: one?.name ?? '', openTime: one?.openTime ?? (venue.openTime || '06:00'),
    peakFrom: one?.peakFrom ?? '', peakPrice: one?.peakPricePaise ? inForm(one.peakPricePaise) : '', peakTo: one?.peakTo ?? '', price: one ? inForm(one.pricePaise) : '',
    slotMinutes: String(one?.slotMinutes ?? 60),
  })
  const [chosen, setChosen] = useState<string[]>(one?.skills ?? [])
  const [days, setDays] = useState<string[]>((one?.days ?? [0, 1, 2, 3, 4, 5, 6]).map(String))
  const [parentId, setParent] = useState(one?.parentId ?? '')
  const [isActive, setActive] = useState(one?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((other) => other !== id) : [...list, id])
  // Only a whole court can have halves, and one that has halves cannot be a half itself.
  const wholes = all.filter((other) => other.kind === 'space' && !other.parentId && other.id !== one?.id)
  const canBeHalf = !isTrainer && wholes.length > 0 && !all.some((other) => other.parentId === one?.id && one !== undefined)

  const save = () =>
    run(async () => {
      const checked = resourceInputSchema.safeParse({
        about: values.about, capacity: toCount(values.capacity), certificate: values.certificate, closeTime: toTime(values.closeTime), days: days.map(Number).sort(),
        gapMinutes: toCount(values.gapMinutes), image: values.image.trim(), isActive, kind, name: values.name, openTime: toTime(values.openTime), parentId: parentId || null,
        peakFrom: toTime(values.peakFrom), peakPricePaise: toPaise(values.peakPrice.trim() || '0'), peakTo: toTime(values.peakTo), pricePaise: toPaise(values.price),
        skills: chosen, slotMinutes: toCount(values.slotMinutes),
      })
      if (!checked.success) {
        const found = Object.fromEntries(checked.error.issues.map(({ path, message }) => [String(path[0]), message]))
        if (toPaise(values.price) === undefined) found.pricePaise = 'Enter an amount, such as 350.'
        return setErrors({ ...found, all: 'Please correct the fields above.' })
      }
      const path = `/fitness/partner/venues/${venue.id}/resources`
      try {
        await api(one ? `${path}/${one.id}` : path, ownedResourceSchema, { body: checked.data, method: one ? 'PUT' : 'POST' })
        onDone()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  const field = (key: keyof typeof values, label: string, props: Partial<Parameters<typeof Input>[0]> = {}, errorKey: string = key) => (
    <Input label={label} onChangeText={(text) => setValues((now) => ({ ...now, [key]: text }))} value={values[key]} {...props} error={errors[errorKey]} />
  )
  const amount = { keyboardType: 'decimal-pad', maxLength: 9 } as const
  const count = { keyboardType: 'number-pad', maxLength: 3 } as const
  const time = { maxLength: 5 } as const
  return (
    <Page onBack={onBack} title={one ? one.name : isTrainer ? 'Add a trainer' : 'Add a court, ground or pool'}>
      {isTrainer && <Text tone="muted">An admin checks the certificate before customers can book. A new name, certificate or skill is checked again.</Text>}
      {field('name', isTrainer ? 'Name of the trainer' : 'Name, such as Court 1', { maxLength: 80 })}
      <Choices label={isTrainer ? 'Teaches' : 'For'} onPress={(id) => setChosen((now) => flip(now, id))} options={(isTrainer ? skills : sports).map((name) => [name, name] as const)} value={chosen} />
      {errors.skills ? <Text tone="danger">{errors.skills}</Text> : null}
      {field('about', 'About (optional)', { maxLength: 400, multiline: true })}
      {isTrainer && field('certificate', 'Certificate and its number', { maxLength: 200 })}
      {canBeHalf && (
        <>
          <Choices label="Is it a half of a bigger one? Booking one then blocks the other." onPress={setParent} options={[['', 'No'], ...wholes.map(({ id, name }) => [id, name] as const)]} value={parentId} />
          {errors.parentId ? <Text tone="danger">{errors.parentId}</Text> : null}
        </>
      )}
      <Box>
        <Strong>Price and hours</Strong>
        {field('price', 'Price for one booking (₹)', amount, 'pricePaise')}
        {field('slotMinutes', 'Minutes for one booking', count)}
        {field('gapMinutes', isTrainer ? 'Minutes to travel or rest after each' : 'Minutes to change over after each', count)}
        {field('capacity', 'How many people may come', count)}
        {field('openTime', 'From (24-hour time)', time)}
        {field('closeTime', 'Until (24-hour time)', time)}
        <Choices label="Days" onPress={(id) => setDays((now) => flip(now, id))} options={weekdayNames.map((name, i) => [String(i), name] as const)} value={days} />
        {errors.days ? <Text tone="danger">{errors.days}</Text> : null}
      </Box>
      <Box>
        <Strong>Peak price (optional)</Strong>
        {field('peakPrice', 'Peak price (₹)', amount, 'peakPricePaise')}
        {field('peakFrom', 'Peak from', { ...time, placeholder: '18:00' })}
        {field('peakTo', 'Peak until', { ...time, placeholder: '22:00' })}
      </Box>
      {field('image', 'Photo link, starts with https:// (optional)', { autoCapitalize: 'none', keyboardType: 'url', maxLength: 500 })}
      <Row>
        <Fill>
          <Strong>Can be booked</Strong>
          <Text size="caption" tone="muted">Off: nobody new can book it. What is booked stays.</Text>
        </Fill>
        <Toggle label="Can be booked" onChange={setActive} value={isActive} />
      </Row>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label={one ? 'Save' : isTrainer ? 'Send for approval' : 'Add'} onPress={() => void save()} />
    </Page>
  )
}

/** One court or trainer, one day at a time: who booked, what is free, and closing it. */
function DayPage({ venue, one, onBack, onEdit }: { venue: OwnedVenueDto; one: OwnedResourceDto; onBack: () => void; onEdit: () => void }) {
  const [days] = useState(() => nextDays(14))
  const [day, setDay] = useState(days[0]!)
  const path = `/fitness/partner/venues/${venue.id}/resources/${one.id}`
  const load = useCallback(() => api(`${path}/day?day=${day}`, resourceDaySchema), [path, day])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  const say = useSay()
  const [busy, run] = useBusy()
  const [isClosing, setIsClosing] = useState(false)
  const [until, setUntil] = useState(day)
  const [reason, setReason] = useState('')
  const send = (address: string, body: object | undefined, done: string) =>
    run(async () => {
      try {
        await api(`${path}/${address}`, z.unknown(), { body, method: 'POST' })
        say(done, 'success')
        setIsClosing(false)
      } catch (e) {
        say(messageOf(e))
      }
      await reload()
    })
  const close = () => {
    const checked = closeSchema.safeParse({ from: day, reason, to: until < day ? day : until })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    void send('close', checked.data, 'Closed. Everyone who had booked gets their money back.')
  }
  return (
    <Page onBack={onBack} title={one.name}>
      <Row>
        <Link label="Change" onPress={onEdit} />
        <Link danger label="Close for some days" onPress={() => { setUntil(day); setIsClosing(!isClosing) }} />
      </Row>
      <Choices label="Day" onPress={setDay} options={days.map((date) => [date, showDay(date)] as const)} value={day} />
      {isClosing && (
        <Box alert>
          <Strong>Close from {showDay(day)}</Strong>
          <Text tone="muted">Every class and booking in this time is cancelled, and the customers get all their money back.</Text>
          <Choices label="Until" onPress={setUntil} options={days.filter((date) => date >= day).map((date) => [date, showDay(date)] as const)} value={until < day ? day : until} />
          <Input label="Reason, which customers read" maxLength={200} onChangeText={setReason} value={reason} />
          <Button busy={busy} disabled={reason.trim().length < 3} label="Close and refund" onPress={close} tone="danger" />
        </Box>
      )}
      {data?.closures.map((closure) => (
        <Box key={closure.id}>
          <Row>
            <Fill>
              <Strong>Closed {showDay(closure.from)}{closure.to === closure.from ? '' : ` to ${showDay(closure.to)}`}</Strong>
              <Text size="caption" tone="muted">{closure.reason}</Text>
            </Fill>
            <Link disabled={busy} label="Open again" onPress={() => void send(`closures/${closure.id}/reopen`, undefined, 'It can be booked again.')} />
          </Row>
        </Box>
      ))}
      {isLoading ? (
        <Loading />
      ) : error && !data ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : data?.slots.length ? (
        data.slots.map((slot) => {
          const booking = data.bookings.find(({ startsAt }) => startsAt === slot.startsAt)
          const [label, tone] = booking ? describeBooking(booking.status) : slot.isFree ? (['Free', 'success'] as const) : (['Not free', 'neutral'] as const)
          return (
            <Box key={slot.startsAt}>
              <Row>
                <Fill>
                  <Strong>{showTime(slot.startsAt)} · {rupees(slot.pricePaise)}{slot.isPeak ? ' peak' : ''}</Strong>
                  {booking && <Text size="caption" tone="muted">{booking.customer.name} · +91 {booking.customer.phone}</Text>}
                  {booking?.learner && <Text size="caption" tone="muted">For {booking.learner.name}, {booking.learner.age}</Text>}
                </Fill>
                <Tag label={label} tone={tone} />
              </Row>
            </Box>
          )
        })
      ) : (
        <Empty icon={CalendarDays}>It is not open on this day.</Empty>
      )}
    </Page>
  )
}
