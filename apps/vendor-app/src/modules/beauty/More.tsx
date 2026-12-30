import { useCallback, useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import { affectedVisitsSchema, beautyReviewSchema, ownedSalonSchema, salonDaySchema, salonUpdateSchema } from '@shared/contracts/beauty'
import type { OwnedSalonDto } from '@shared/contracts/beauty'
import { CalendarOff, ChartColumn, Clock, LogOut, PackageOpen, Plus, HandCoins, ShieldCheck, ShoppingBag, Star, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Loading, MenuRow, Page, Row, Stars, Strong, Text, Thumb } from '../../ui'
import { colors, fs, serif } from './skin'
import { useLoad } from '../../useLoad'
import { salonPath } from './data'
import { SaveBar, WeekStrip } from './look'
import { dateOf, fromForm, inForm, plural, rupees, showDay, toCount, toForm, toPaise } from './model'
import { DayStepper, HoursEditor, problemsIn, ToggleRow, useAct, useToday } from './parts'
import { MAX_PHOTOS, Photos, usePhotos } from './Photos'
import { VisitCard } from './VisitCard'

export type MorePage = 'settings' | 'closeDay' | 'sales' | 'withdraw' | 'reviews' | 'shop' | 'orders' | 'clinic' | 'addSalon'

const clinicSub: Record<OwnedSalonDto['clinicStatus'], string> = {
  '': 'Needed before you can offer laser', approved: 'Approved', pending: 'We are checking it', rejected: 'Please correct it',
}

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
      <View style={styles.salon}>
        <View style={styles.photo}><Thumb icon={Store} image={photoUrl(salon.photos[0] ?? '')} radius={18} size={66} /></View>
        <View style={styles.words}>
          <NativeText numberOfLines={2} style={styles.name}>{salon.name}</NativeText>
          <NativeText numberOfLines={2} style={styles.place}>{[salon.addressLine, salon.area, salon.city].filter(Boolean).join(', ')}</NativeText>
          <View style={styles.rating}>
            <Star color={colors.goldOn} fill={colors.goldOn} size={13} />
            <NativeText style={styles.ratingText}>{salon.ratingCount ? `${salon.rating.toFixed(1)} from ${plural(salon.ratingCount, 'rating')}` : 'Not rated yet'}</NativeText>
          </View>
        </View>
      </View>
      <Heading>Your business</Heading>
      <Box>
        <MenuRow icon={ChartColumn} onPress={() => onOpen('sales')} sub="Sales, commission and your balance" title="Sales by day" />
        <MenuRow icon={HandCoins} onPress={() => onOpen('withdraw')} sub="Get your balance by bank transfer or UPI" title="Withdraw" />
        <MenuRow icon={PackageOpen} onPress={() => onOpen('orders')} sub="Sold packages, products and courses" title="Orders" />
        <MenuRow icon={Star} onPress={() => onOpen('reviews')} sub={salon.ratingCount ? `${salon.rating.toFixed(1)} from ${plural(salon.ratingCount, 'rating')}` : 'Not rated yet'} title="Reviews" />
      </Box>
      <Heading>Your salon</Heading>
      <Box>
        <MenuRow icon={Clock} onPress={() => onOpen('settings')} sub="Bookings, home visits, opening hours and photo" title="Salon settings" />
        <MenuRow icon={ShoppingBag} onPress={() => onOpen('shop')} sub="Products, packages and courses" title="My shop" />
        <MenuRow icon={ShieldCheck} onPress={() => onOpen('clinic')} sub={clinicSub[salon.clinicStatus]} title="Clinic licence for laser" />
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
        <Text tone="muted">{user.name ? `${user.name}, ` : ''}+91 {user.phone}</Text>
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
  const photos = usePhotos(salon.photos, MAX_PHOTOS)
  const [hours, setHours] = useState(() => toForm(salon.hours))
  const [exceptions, setExceptions] = useState(salon.exceptions)
  const [offersHome, setHome] = useState(salon.offersHome)
  const [travel, setTravel] = useState(inForm(salon.travelPaise))
  const [radius, setRadius] = useState(String(salon.homeRadiusKm))
  const [way, setWay] = useState(String(salon.travelMinutes))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const today = useToday()
  const send = async () => {
    const checked = salonUpdateSchema.safeParse({
      autoConfirm, description, isAcceptingBookings, offersHome, hours: fromForm(hours),
      homeRadiusKm: toCount(radius),
      travelMinutes: toCount(way),
      travelPaise: toPaise(travel || '0') ?? NaN,
      exceptions: exceptions.filter(({ date }) => date >= today),
      photos: photos.list,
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
    <Page bar={<SaveBar busy={busy} disabled={photos.busy} error={errors.all} onPress={() => void send()} />} onBack={onBack} title="Salon settings">
      <Box>
        <ToggleRow note="Off: customers see that you take no bookings now." onChange={setAccepting} title="Take bookings" value={isAcceptingBookings} />
        <ToggleRow note={autoConfirm ? 'A free time is confirmed at once.' : 'You answer every booking yourself. Without an answer it is declined.'} onChange={setAuto} title="Confirm by itself" value={autoConfirm} />
      </Box>
      <Box>
        <ToggleRow note="Customers can book the services you mark for it at their home." onChange={setHome} title="Visits at home" value={offersHome} />
        {offersHome && (
          <>
            <Input error={errors.travelPaise && 'Enter a price, or 0.'} keyboardType="decimal-pad" label="Travel charge for each visit (₹, 0 is free)" maxLength={8} onChangeText={setTravel} value={travel} />
            <Input error={errors.homeRadiusKm && 'Enter 1 to 50 km.'} keyboardType="number-pad" label="How far do you go? (km)" maxLength={2} onChangeText={setRadius} value={radius} />
            <Input error={errors.travelMinutes && 'Enter 0 to 180 minutes.'} keyboardType="number-pad" label="Time for the way, before and after (minutes)" maxLength={3} onChangeText={setWay} value={way} />
          </>
        )}
      </Box>
      <Input label="About the salon" maxLength={500} multiline onChangeText={setDescription} value={description} />
      <Photos error={Object.keys(errors).some((path) => path.startsWith('photos')) ? 'Please add this photo again.' : undefined} label="Photos of the salon" photos={photos} />
      <Heading>Opening hours</Heading>
      <HoursEditor errors={errors} form={hours} onChange={setHours} />
      {closed.length > 0 && (
        <Card title="Closed days">
          {closed.map(({ date, reason, slots }) => (
            <Row key={date}>
              <Fill><Text>{showDay(date, today)}{slots.length ? ', other hours' : ''}{reason ? `, ${reason}` : ''}</Text></Fill>
              <Button label="Open again" onPress={() => setExceptions((now) => now.filter((day) => day.date !== date))} tone="soft" />
            </Row>
          ))}
        </Card>
      )}
      <Text size="caption" tone="muted">Name, address and phone of an approved salon are changed by our support.</Text>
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
      <Button busy={busy} disabled={reason.trim().length < 3} label="Close this day" onPress={() => void send()} tone="danger" />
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
  const lines = day && ([['Sales', day.salesPaise], ['Paid to Infinity', day.onlinePaise], ['Paid at the salon', day.salonPaise], ['Of it, visits of packages', day.planPaise], ['Of it, products and courses', day.shopPaise], ['Commission', -day.commissionPaise]] as const).filter(([name, paise]) => paise !== 0 || !name.startsWith('Of it'))
  return (
    <Page onBack={onBack} tail={<WeekStrip date={date} onChange={setDate} today={today} />} title="Sales by day">
      {isLoading ? <Loading /> : error && !day ? <Failed error={error} onRetry={() => void reload()} /> : lines && (
        <Box>
          <Text tone="muted">{showDay(date, today)}, {plural(day.visits, 'finished visit')}{day.noShows ? `, ${plural(day.noShows, 'no-show')}` : ''}</Text>
          {lines.map(([name, paise], i) => (
            <Row key={name}><Fill><Text tone={i ? 'muted' : 'body'}>{name}</Text></Fill>{i ? <Strong>{rupees(paise)}</Strong> : <Text size="title">{rupees(paise)}</Text>}</Row>
          ))}
        </Box>
      )}
      <Card title="Your balance">
        <Text size="title">{balance.data ? rupees(balance.data.balancePaise) : '…'}</Text>
        <Text size="caption" tone="muted">Online payments less commission, for all your salons. Below zero is commission you still owe for visits paid at the salon.</Text>
      </Card>
    </Page>
  )
}

export function ReviewsPage({ salon, onBack }: { salon: OwnedSalonDto; onBack: () => void }) {
  const today = useToday()
  const load = useCallback(() => api(`/beauty/salons/${salon.id}/reviews`, z.array(beautyReviewSchema)), [salon.id])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} title="Reviews">
      {data && salon.ratingCount > 0 && (
        <Box>
          <Row><Text size="title">{salon.rating.toFixed(1)}</Text><Stars size={18} value={salon.rating} /><Fill><Text tone="muted">{plural(salon.ratingCount, 'rating')}</Text></Fill></Row>
        </Box>
      )}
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

const styles = StyleSheet.create({
  salon: { alignItems: 'center', backgroundColor: colors.deep, borderRadius: 24, flexDirection: 'row', gap: 14, padding: 16 },
  photo: { borderColor: colors.goldOn, borderRadius: 21, borderWidth: 1.5, padding: 2 },
  words: { flex: 1, gap: 4 },
  name: { ...serif, color: colors.white, fontSize: 19 },
  place: { color: 'rgba(255,255,255,0.78)', fontSize: fs.secondary, lineHeight: 17 },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  ratingText: { color: colors.goldOn, fontSize: fs.secondary, fontWeight: '700' },
})
