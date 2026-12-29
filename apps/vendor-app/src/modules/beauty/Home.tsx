import { useCallback, useState } from 'react'
import { Linking, Pressable, StatusBar, StyleSheet, Text as NativeText, View } from 'react-native'
import { ownedSalonSchema, salonDaySchema } from '@shared/contracts/beauty'
import type { AppointmentDto, OwnedSalonDto } from '@shared/contracts/beauty'
import { CalendarCheck, CalendarOff, CircleCheck, PackageOpen, Phone, ShoppingBag, Store, UserPlus, Wallet } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import Svg, { Circle } from 'react-native-svg'
import { api, photoUrl } from '../../api'
import { Count, OnlineToggle } from '../../dashboard'
import { Thumb, useNow, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { salonPath } from './data'
import { Avatar } from './look'
import { greeting, isInHouse, isLive, plural, rupees, showTime } from './model'
import { reasonOf } from './parts'
import { colors, fs, serif, shadow } from './skin'

/** The green behind the top of the first page. It goes on in `HomeHero`, which scrolls. */
export const HomeBackdrop = () => (
  <View style={[StyleSheet.absoluteFill, styles.green]}>
    <StatusBar barStyle="light-content" />
  </View>
)

/** The salon and the switch for taking bookings, always in reach. The switch moves at once and moves back when the server refuses. */
export function HomeHeader({ salon, onChanged }: { salon: OwnedSalonDto; onChanged: () => Promise<void> }) {
  const say = useSay()
  const now = useNow(60_000)
  const [wanted, setWanted] = useState<boolean>()
  const isOn = wanted ?? salon.isAcceptingBookings
  const isWaiting = salon.status !== 'approved' || !salon.isActive
  const flip = async () => {
    setWanted(!isOn)
    try {
      await api(salonPath(salon.id), ownedSalonSchema, { body: { isAcceptingBookings: !isOn }, method: 'PATCH' })
      await onChanged()
    } catch (e) {
      say(reasonOf(e))
    }
    setWanted(undefined)
  }
  return (
    <View style={styles.header}>
      <View style={styles.photo}><Thumb icon={Store} image={photoUrl(salon.photos[0] ?? '')} radius={23} size={46} /></View>
      <View style={styles.fill}>
        <NativeText style={styles.hello}>{greeting(now)}</NativeText>
        <NativeText accessibilityRole="header" numberOfLines={1} style={styles.salon}>{salon.name}</NativeText>
      </View>
      <OnlineToggle disabled={isWaiting || wanted !== undefined} onPress={() => void flip()} state={isWaiting ? 'waiting' : isOn ? 'on' : 'off'} />
    </View>
  )
}

/** Today in numbers. */
export function HomeHero({ salon, date, visits }: { salon: OwnedSalonDto; date: string; visits: AppointmentDto[] | undefined }) {
  const load = useCallback(() => api(`${salonPath(salon.id)}/day?date=${date}`, salonDaySchema), [salon.id, date])
  const { data: day } = useLoad(load, 60_000)
  const planned = visits?.filter(({ status }) => !['cancelled', 'declined', 'expired', 'awaiting_payment', 'requested'].includes(status))
  const toCollect = planned?.filter(({ status }) => status !== 'no_show').reduce((sum, { duePaise }) => sum + duePaise, 0)
  const state =
    salon.status !== 'approved' ? 'Customers see you once an admin approves the salon.'
    : !salon.isActive ? 'An admin switched the salon off. Please contact support.'
    : !salon.isAcceptingBookings ? 'You are offline. Customers cannot book you now.'
    : salon.autoConfirm ? 'Free times are confirmed by themselves.'
    : 'You answer every booking yourself.'
  return (
    <View style={[styles.hero, styles.green]}>
      <Svg height={240} style={styles.rings} width={240}>
        {[50, 80, 110].map((r) => <Circle cx={120} cy={120} fill="none" key={r} r={r} stroke={colors.goldOn} strokeOpacity={0.2} strokeWidth={1} />)}
      </Svg>
      <View>
        <NativeText style={styles.label}>Sales today</NativeText>
        {day ? <Count format={rupees} money style={styles.sales} value={day.salesPaise} /> : <NativeText style={styles.sales}>–</NativeText>}
        <NativeText style={styles.state}>{state}</NativeText>
      </View>
      <View style={styles.stats}>
        <Stat icon={CalendarCheck} label="Visits" value={planned && String(planned.length)} />
        <View style={styles.rule} />
        <Stat icon={CircleCheck} label="Finished" value={day && String(day.visits)} />
        <View style={styles.rule} />
        <Stat icon={Wallet} label="To collect" value={toCollect === undefined ? undefined : rupees(toCollect)} />
      </View>
    </View>
  )
}

const Stat = ({ icon: Icon, label, value = '–' }: { icon: LucideIcon; label: string; value?: string | undefined }) => (
  <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.stat}>
    <NativeText adjustsFontSizeToFit numberOfLines={1} style={styles.statValue}>{value}</NativeText>
    <View style={styles.statName}>
      <Icon color={colors.goldOn} size={13} />
      <NativeText numberOfLines={1} style={styles.statLabel}>{label}</NativeText>
    </View>
  </View>
)

/** The white card over the lower edge of the green. */
export const QuickActions = ({ toPack, onOpen }: { toPack: number; onOpen: (page: 'walkIn' | 'orders' | 'shop' | 'closeDay') => void }) => (
  <View style={styles.actions}>
    <Action icon={UserPlus} label="Walk-in" onPress={() => onOpen('walkIn')} />
    <Action badge={toPack} icon={PackageOpen} label="Orders" onPress={() => onOpen('orders')} />
    <Action icon={ShoppingBag} label="My shop" onPress={() => onOpen('shop')} />
    <Action icon={CalendarOff} label="Close day" onPress={() => onOpen('closeDay')} />
  </View>
)
const Action = ({ icon: Icon, label, badge = 0, onPress }: { icon: LucideIcon; label: string; badge?: number; onPress: () => void }) => (
  <Pressable accessibilityLabel={badge ? `${label}, ${badge} waiting` : label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
    <View style={styles.actionIcon}>
      <Icon color={colors.primary} size={21} />
      {badge > 0 && <View style={styles.badge}><NativeText style={styles.badgeText}>{badge > 9 ? '9+' : badge}</NativeText></View>}
    </View>
    <NativeText maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.actionText}>{label}</NativeText>
  </Pressable>
)

/** Who is here now, or who comes next. */
export function NextCard({ visit, onOpen }: { visit: AppointmentDto; onOpen: () => void }) {
  const now = useNow()
  const minutes = Math.round((Date.parse(visit.startAt) - now) / 60_000)
  const isLate = !isInHouse(visit) && minutes < 0
  const when = isInHouse(visit) ? (visit.status === 'on_the_way' ? 'On the way' : 'With you now') : isLate ? (minutes > -60 ? `${plural(-minutes, 'minute')} late` : 'Not arrived yet') : minutes < 60 ? `In ${plural(minutes, 'minute')}` : 'Next customer'
  const items = visit.items.filter(isLive)
  return (
    <View style={styles.next}>
      <View style={styles.nextTop}>
        <NativeText style={[styles.nextWhen, isLate && styles.late]}>{when}</NativeText>
        <NativeText style={styles.nextTime}>{showTime(visit.startAt)} to {showTime(visit.endAt)}</NativeText>
      </View>
      <View style={styles.nextWho}>
        <Avatar name={visit.customer.name} size={52} />
        <View style={styles.fill}>
          <NativeText numberOfLines={1} style={styles.nextName}>{visit.customer.name || 'Customer'}</NativeText>
          <NativeText numberOfLines={2} style={styles.nextWhat}>{items.map(({ name, staff }) => `${name} with ${staff.name}`).join(', ')}</NativeText>
        </View>
      </View>
      <View style={styles.nextButtons}>
        <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.open, pressed && styles.pressed]}><NativeText style={styles.openText}>Open visit</NativeText></Pressable>
        {visit.customer.phone ? (
          <Pressable accessibilityLabel={`Call ${visit.customer.name || 'the customer'}`} accessibilityRole="button" onPress={() => void Linking.openURL(`tel:+91${visit.customer.phone}`)} style={({ pressed }) => [styles.call, pressed && styles.pressed]}>
            <Phone color={colors.primary} size={19} />
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  pressed: { opacity: 0.6 },
  green: { backgroundColor: colors.deep },
  header: { alignItems: 'center', flexDirection: 'row', gap: 11, paddingBottom: 12 },
  photo: { borderColor: colors.goldOn, borderRadius: 26, borderWidth: 1.5, padding: 2 },
  hello: { color: colors.goldOn, fontSize: fs.secondary, fontWeight: '600' },
  salon: { ...serif, color: colors.white, fontSize: 19 },

  // From edge to edge of the page, whose content has a padding of 16.
  hero: { borderBottomLeftRadius: 32, borderBottomRightRadius: 32, gap: 20, marginHorizontal: -16, marginTop: -16, overflow: 'hidden', paddingBottom: 62, paddingHorizontal: 20, paddingTop: 14 },
  rings: { position: 'absolute', right: -80, top: -70 },
  label: { color: 'rgba(255,255,255,0.75)', fontSize: fs.body, fontWeight: '600' },
  sales: { color: colors.white, fontSize: 42, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: -0.5 },
  state: { color: 'rgba(255,255,255,0.75)', fontSize: fs.secondary, marginTop: 2 },
  stats: { alignItems: 'center', flexDirection: 'row' },
  stat: { alignItems: 'center', flex: 1, gap: 4 },
  statValue: { color: colors.white, fontSize: 21, fontVariant: ['tabular-nums'], fontWeight: '800' },
  statName: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  statLabel: { color: 'rgba(255,255,255,0.8)', fontSize: fs.secondary, fontWeight: '600' },
  rule: { backgroundColor: 'rgba(227,194,122,0.35)', height: 34, width: 1 },

  actions: { backgroundColor: colors.surface, borderRadius: 24, flexDirection: 'row', marginTop: -54, paddingHorizontal: 6, paddingVertical: 14, ...shadow },
  action: { alignItems: 'center', flex: 1, gap: 7 },
  actionIcon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 17, height: 48, justifyContent: 'center', width: 48 },
  actionText: { color: colors.text, fontSize: fs.secondary, fontWeight: '600' },
  badge: { alignItems: 'center', backgroundColor: colors.danger, borderColor: colors.white, borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', minWidth: 22, paddingHorizontal: 4, position: 'absolute', right: -7, top: -6 },
  badgeText: { color: colors.white, fontSize: fs.meta, fontWeight: '800' },

  next: { backgroundColor: colors.sand, borderColor: colors.border, borderRadius: 24, borderWidth: 1, gap: 14, padding: 16 },
  nextTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  nextWhen: { color: colors.goldInk, fontSize: fs.card, fontWeight: '800' },
  late: { color: colors.danger },
  nextTime: { color: colors.text, fontSize: fs.body, fontVariant: ['tabular-nums'], fontWeight: '700' },
  nextWho: { alignItems: 'center', flexDirection: 'row', gap: 13 },
  nextName: { ...serif, color: colors.text, fontSize: 20 },
  nextWhat: { color: colors.textSecondary, fontSize: fs.body, lineHeight: 19 },
  nextButtons: { flexDirection: 'row', gap: 10 },
  open: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 24, flex: 1, height: 48, justifyContent: 'center' },
  openText: { color: colors.white, fontSize: fs.card, fontWeight: '700' },
  call: { alignItems: 'center', backgroundColor: colors.white, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
})
