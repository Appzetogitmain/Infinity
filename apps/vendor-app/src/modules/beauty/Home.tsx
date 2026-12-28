import { useCallback, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { ownedSalonSchema, salonDaySchema } from '@shared/contracts/beauty'
import type { AppointmentDto, OwnedSalonDto } from '@shared/contracts/beauty'
import { CalendarCheck, CalendarOff, CircleCheck, IndianRupee, PackageOpen, Phone, ShoppingBag, Store, UserPlus, Wallet } from 'lucide-react-native'
import { api, photoUrl } from '../../api'
import { Kpi, Kpis, StatusCard } from '../../dashboard'
import { colors, fs } from '../../theme'
import { Gradient, Text, Thumb, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { salonPath } from './data'
import { Tile, Tiles } from './look'
import { isInHouse, isLive, plural, rupees, showTime } from './model'
import { reasonOf } from './parts'

/** The salon at the top of the first page. */
export const HomeHeader = ({ salon }: { salon: OwnedSalonDto }) => (
  <View style={styles.header}>
    <Thumb icon={Store} image={photoUrl(salon.photos[0] ?? '')} size={48} />
    <View style={styles.fill}>
      <NativeText accessibilityRole="header" numberOfLines={1} style={styles.salon}>{salon.name}</NativeText>
      <NativeText numberOfLines={1} style={styles.place}>
        {salon.area || salon.city}{salon.ratingCount ? `, ${salon.rating.toFixed(1)} stars from ${plural(salon.ratingCount, 'rating')}` : ', no ratings yet'}
      </NativeText>
    </View>
  </View>
)

/** The switch for taking bookings. It moves at once and moves back when the server refuses. */
export function BookingSwitch({ salon, onChanged }: { salon: OwnedSalonDto; onChanged: () => Promise<void> }) {
  const [wanted, setWanted] = useState<boolean>()
  const [error, setError] = useState('')
  const isOn = wanted ?? salon.isAcceptingBookings
  const isWaiting = salon.status !== 'approved' || !salon.isActive
  const flip = async () => {
    setWanted(!isOn)
    setError('')
    try {
      await api(salonPath(salon.id), ownedSalonSchema, { body: { isAcceptingBookings: !isOn }, method: 'PATCH' })
      await onChanged()
    } catch (e) {
      setError(reasonOf(e))
    }
    setWanted(undefined)
  }
  return (
    <>
      <StatusCard
        disabled={isWaiting || wanted !== undefined}
        onPress={() => void flip()}
        state={isWaiting ? 'waiting' : isOn ? 'on' : 'off'}
        sub={
          salon.status !== 'approved' ? 'Customers see you once an admin approves the salon.'
          : !salon.isActive ? 'An admin switched the salon off. Please contact support.'
          : isOn ? (salon.autoConfirm ? 'Free times are confirmed by themselves' : 'You answer every booking yourself')
          : 'Customers cannot book you now'
        }
        title={salon.status !== 'approved' ? 'Waiting for approval' : !salon.isActive ? 'Switched off' : isOn ? 'Taking bookings' : 'Not taking bookings'}
      />
      {error !== '' && <Text tone="danger">{error}</Text>}
    </>
  )
}

/** Who is here now, or who comes next. The one dark card of the page. */
export function NextCard({ visit, onOpen }: { visit: AppointmentDto; onOpen: () => void }) {
  const now = useNow()
  const minutes = Math.round((Date.parse(visit.startAt) - now) / 60_000)
  const when = isInHouse(visit) ? (visit.status === 'on_the_way' ? 'On the way' : 'With you now') : minutes < 0 ? `${plural(-minutes, 'minute')} late` : minutes < 60 ? `In ${plural(minutes, 'minute')}` : 'Next customer'
  const items = visit.items.filter(isLive)
  return (
    <View style={styles.next}>
      <Gradient />
      <View style={styles.nextTop}>
        <NativeText style={styles.nextWhen}>{when}</NativeText>
        <NativeText style={styles.nextTime}>{showTime(visit.startAt)} to {showTime(visit.endAt)}</NativeText>
      </View>
      <View>
        <NativeText numberOfLines={1} style={styles.nextName}>{visit.customer.name || 'Customer'}</NativeText>
        <NativeText numberOfLines={2} style={styles.nextWhat}>{items.map(({ name, staff }) => `${name} with ${staff.name}`).join(', ')}</NativeText>
      </View>
      <View style={styles.nextButtons}>
        <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.open, pressed && styles.pressed]}><NativeText style={styles.openText}>Open visit</NativeText></Pressable>
        {visit.customer.phone ? (
          <Pressable accessibilityLabel={`Call ${visit.customer.name || 'the customer'}`} accessibilityRole="button" onPress={() => void Linking.openURL(`tel:+91${visit.customer.phone}`)} style={({ pressed }) => [styles.call, pressed && styles.pressed]}>
            <Phone color={colors.white} size={18} />
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

/** The numbers of today. */
export function TodayNumbers({ salonId, date, visits }: { salonId: string; date: string; visits: AppointmentDto[] | undefined }) {
  const load = useCallback(() => api(`${salonPath(salonId)}/day?date=${date}`, salonDaySchema), [salonId, date])
  const { data: day } = useLoad(load, 60_000)
  const planned = visits?.filter(({ status }) => !['cancelled', 'declined', 'expired', 'awaiting_payment', 'requested'].includes(status))
  const toCollect = planned?.filter(({ status }) => status !== 'no_show').reduce((sum, { duePaise }) => sum + duePaise, 0)
  return (
    <Kpis>
      <Kpi icon={CalendarCheck} label="Visits today" note="Booked for today" value={planned?.length} />
      <Kpi icon={CircleCheck} label="Finished" note={day?.noShows ? `${day.noShows} did not come` : 'Visits done today'} value={day?.visits} />
      <Kpi format={rupees} icon={IndianRupee} label="Sales today" money note="Finished visits and orders" value={day?.salesPaise} />
      <Kpi format={rupees} icon={Wallet} label="To collect" money note="Still open today" value={toCollect} />
    </Kpis>
  )
}

export const QuickActions = ({ toPack, onOpen }: { toPack: number; onOpen: (page: 'walkIn' | 'orders' | 'shop' | 'closeDay') => void }) => (
  <Tiles>
    <Tile icon={UserPlus} label="Walk-in" onPress={() => onOpen('walkIn')} />
    <Tile badge={toPack} icon={PackageOpen} label="Orders" onPress={() => onOpen('orders')} />
    <Tile icon={ShoppingBag} label="My shop" onPress={() => onOpen('shop')} />
    <Tile icon={CalendarOff} label="Close day" onPress={() => onOpen('closeDay')} />
  </Tiles>
)

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
  header: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52 },
  salon: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
  place: { color: colors.textSecondary, fontSize: fs.secondary },
  next: { borderRadius: 20, gap: 12, overflow: 'hidden', padding: 16 },
  nextTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  nextWhen: { color: '#FDBA74', fontSize: fs.body, fontWeight: '700' },
  nextTime: { color: 'rgba(255,255,255,0.8)', fontSize: fs.body, fontVariant: ['tabular-nums'], fontWeight: '600' },
  nextName: { color: colors.white, fontSize: 22, fontWeight: '700' },
  nextWhat: { color: 'rgba(255,255,255,0.8)', fontSize: fs.body, lineHeight: 19, marginTop: 3 },
  nextButtons: { flexDirection: 'row', gap: 10 },
  open: { alignItems: 'center', backgroundColor: colors.white, borderRadius: 22, flex: 1, height: 44, justifyContent: 'center' },
  openText: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  call: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
})
