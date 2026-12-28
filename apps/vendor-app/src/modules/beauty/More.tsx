import { useCallback, useState } from 'react'
import { affectedVisitsSchema, beautyReviewSchema, ownedSalonSchema, salonDaySchema, salonUpdateSchema } from '@shared/contracts/beauty'
import type { OwnedSalonDto } from '@shared/contracts/beauty'
import { CalendarOff, ChartColumn, Clock, LogOut, Plus, Star, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Loading, MenuRow, Page, Row, Stars, Strong, Text } from '../../ui'
import { colors } from '../../theme'
import { useLoad } from '../../useLoad'
import { salonPath } from './data'
import { dateOf, fromForm, plural, rupees, showDay, toForm } from './model'
import { DayStepper, HoursEditor, problemsIn, ToggleRow, useAct, useToday } from './parts'
import { VisitCard } from './VisitCard'

export type MorePage = 'settings' | 'closeDay' | 'sales' | 'reviews' | 'addSalon'

export function More({ salon, salons, user, onChoose, onOpen, onLogout }: {
  salon: OwnedSalonDto
  salons: OwnedSalonDto[]
  user: { phone: string; name: string }
  onChoose: (id: string) => void
  onOpen: (page: MorePage) => void
  onLogout: () => void
}) {
  return (
    <>
      <Heading>Your business</Heading>
      <Box>
        <MenuRow icon={ChartColumn} onPress={() => onOpen('sales')} sub="Sales, commission and your balance" title="Sales by day" />
        <MenuRow icon={Star} onPress={() => onOpen('reviews')} sub={salon.ratingCount ? `${salon.rating.toFixed(1)} from ${plural(salon.ratingCount, 'rating')}` : 'Not rated yet'} title="Reviews" />
      </Box>
      <Heading>Your salon</Heading>
      <Box>
        <MenuRow icon={Clock} onPress={() => onOpen('settings')} sub="Bookings, opening hours, photo and text" title="Salon settings" />
        <MenuRow icon={CalendarOff} onPress={() => onOpen('closeDay')} sub="A holiday, or when something goes wrong" title="Close a day" />
        <MenuRow icon={Plus} onPress={() => onOpen('addSalon')} sub="Register one more salon" title="Add a branch" />
      </Box>
      {salons.length > 1 && (
        <Box>
          <Row><Store color={colors.accent} size={18} /><Strong>Branch</Strong></Row>
          <Choices label="Show" onPress={onChoose} options={salons.map(({ id, name, area, city }) => [id, `${name}, ${area || city}`] as const)} value={salon.id} />
        </Box>
      )}
      <Heading>Your login</Heading>
      <Box>
        <Text tone="muted">{user.name ? `${user.name} · ` : ''}+91 {user.phone}</Text>
        <MenuRow danger icon={LogOut} onPress={onLogout} title="Log out" />
      </Box>
    </>
  )
}

export function SettingsPage({ salon, onBack, onDone }: { salon: OwnedSalonDto; onBack: () => void; onDone: () => Promise<void> }) {
  const { act, busy } = useAct()
  const [isAcceptingBookings, setAccepting] = useState(salon.isAcceptingBookings)
  const [autoConfirm, setAuto] = useState(salon.autoConfirm)
  const [description, setDescription] = useState(salon.description)
  const [photos, setPhotos] = useState(salon.photos.join('\n'))
  const [hours, setHours] = useState(() => toForm(salon.hours))
  const [exceptions, setExceptions] = useState(salon.exceptions)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const today = useToday()
  const send = async () => {
    const checked = salonUpdateSchema.safeParse({
      autoConfirm, description, isAcceptingBookings, hours: fromForm(hours),
      exceptions: exceptions.filter(({ date }) => date >= today),
      photos: photos.split(/\s+/).filter(Boolean),
    })
    if (!checked.success) return setErrors({ ...problemsIn(checked.error), all: 'Please correct the fields above.' })
    setErrors({})
    await act(async () => {
      await api(salonPath(salon.id), ownedSalonSchema, { body: checked.data, method: 'PATCH' })
      await onDone()
    }, 'Saved.')
  }
  const closed = exceptions.filter(({ date }) => date >= today)
  return (
    <Page onBack={onBack} title="Salon settings">
      <Box>
        <ToggleRow note="Off: customers see that you take no bookings now." onChange={setAccepting} title="Take bookings" value={isAcceptingBookings} />
        <ToggleRow note={autoConfirm ? 'A free time is confirmed at once.' : 'You answer every booking yourself. Without an answer it is declined.'} onChange={setAuto} title="Confirm by itself" value={autoConfirm} />
      </Box>
      <Input label="About the salon" maxLength={500} multiline onChangeText={setDescription} value={description} />
      <Input autoCapitalize="none" error={Object.keys(errors).some((path) => path.startsWith('photos')) ? 'Each link must start with https://. At most 10.' : undefined} label="Photo links, one on each line" multiline onChangeText={setPhotos} value={photos} />
      <Heading>Opening hours</Heading>
      <HoursEditor errors={errors} form={hours} onChange={setHours} />
      {closed.length > 0 && (
        <Card title="Closed days">
          {closed.map(({ date, reason, slots }) => (
            <Row key={date}>
              <Fill><Text>{showDay(date, today)}{slots.length ? ' · other hours' : ''}{reason ? ` · ${reason}` : ''}</Text></Fill>
              <Button label="Open again" onPress={() => setExceptions((now) => now.filter((day) => day.date !== date))} tone="soft" />
            </Row>
          ))}
        </Card>
      )}
      <Text size="caption" tone="muted">Name, address and phone of an approved salon are changed by our support.</Text>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Save" onPress={() => void send()} />
    </Page>
  )
}

const reasons = [['Holiday', 'Holiday'], ['Power cut', 'Power cut'], ['Staff not available', 'Staff not available']] as const

export function CloseDayPage({ salon, onBack, onDone, onOpen }: { salon: OwnedSalonDto; onBack: () => void; onDone: () => Promise<void>; onOpen: (id: string) => void }) {
  const { act, busy } = useAct()
  const today = useToday()
  const [date, setDate] = useState(today)
  const [reason, setReason] = useState('')
  const [cancelVisits, setCancel] = useState(false)
  const [touched, setTouched] = useState<z.infer<typeof affectedVisitsSchema>['visits']>()
  const send = () =>
    act(async () => {
      const { visits } = await api(`${salonPath(salon.id)}/close-day`, affectedVisitsSchema, { body: { cancelVisits, date, reason: reason.trim() }, method: 'POST' })
      setTouched(visits)
      await onDone()
    }, 'The day is closed.')
  return (
    <Page onBack={onBack} title="Close a day">
      <Text tone="muted">Nobody can book on this day any more. You can open it again in the salon settings.</Text>
      <Box><DayStepper date={date} min={today} onChange={(next) => { setDate(next); setTouched(undefined) }} today={today} /></Box>
      <Choices label="Reason" onPress={setReason} options={reasons} value={reasons.find(([one]) => one === reason)?.[0]} />
      <Input label="Or write it" maxLength={120} onChangeText={setReason} value={reason} />
      <Box>
        <ToggleRow note="Every customer of that day gets the full price back." onChange={setCancel} title="Also cancel the visits" value={cancelVisits} />
      </Box>
      <Button busy={busy} disabled={reason.trim().length < 3} label={`Close ${showDay(date, today)}`} onPress={() => void send()} tone="danger" />
      {touched && (
        <>
          <Heading>{touched.length ? 'Visits on this day' : 'No visits on this day'}</Heading>
          {touched.map((visit) => <VisitCard key={visit.id} onOpen={() => onOpen(visit.id)} visit={visit} />)}
        </>
      )}
    </Page>
  )
}

const balanceSchema = z.object({ balancePaise: z.number().int() })
const fetchBalance = () => api('/beauty/partner/balance', balanceSchema)

export function SalesPage({ salon, onBack }: { salon: OwnedSalonDto; onBack: () => void }) {
  const today = useToday()
  const [date, setDate] = useState(today)
  const load = useCallback(() => api(`${salonPath(salon.id)}/day?date=${date}`, salonDaySchema), [salon.id, date])
  const { data: day, error, reload, isLoading } = useLoad(load)
  const balance = useLoad(fetchBalance)
  const lines = day && ([['Sales', day.salesPaise], ['Paid in the app', day.onlinePaise], ['Paid at the salon', day.salonPaise], ['Commission', -day.commissionPaise]] as const)
  return (
    <Page onBack={onBack} title="Sales by day">
      <Card title="Your balance">
        <Strong>{balance.data ? rupees(balance.data.balancePaise) : '…'}</Strong>
        <Text size="caption" tone="muted">Online payments less commission, for all your salons. Below zero is commission you still owe for visits paid at the salon.</Text>
      </Card>
      <Box><DayStepper date={date} onChange={setDate} today={today} /></Box>
      {isLoading ? <Loading /> : error && !day ? <Failed error={error} onRetry={() => void reload()} /> : lines && (
        <Card title={showDay(date, today)}>
          {lines.map(([name, paise]) => <Row key={name}><Fill><Text>{name}</Text></Fill><Strong>{rupees(paise)}</Strong></Row>)}
          <Text tone="muted">{plural(day.visits, 'finished visit')} · {plural(day.noShows, 'no-show')}</Text>
        </Card>
      )}
    </Page>
  )
}

export function ReviewsPage({ salon, onBack }: { salon: OwnedSalonDto; onBack: () => void }) {
  const today = useToday()
  const load = useCallback(() => api(`/beauty/salons/${salon.id}/reviews`, z.array(beautyReviewSchema)), [salon.id])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} title="Reviews">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : !data.length ? <Empty icon={Star}>No reviews yet. Customers can rate a visit once it is finished.</Empty> : null}
      {data?.map((review) => (
        <Box key={review.id}>
          <Row><Fill><Strong>{review.customerName}</Strong></Fill><Stars value={review.rating} /></Row>
          {review.comment ? <Text>{review.comment}</Text> : null}
          <Text size="caption" tone="muted">{showDay(dateOf(review.createdAt), today)}</Text>
        </Box>
      ))}
    </Page>
  )
}
