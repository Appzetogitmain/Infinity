import { useState } from 'react'
import { Pressable, StatusBar, StyleSheet, Text as NativeText, View } from 'react-native'
import { ownedPlaceSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto, OwnedPlaceDto } from '@shared/contracts/healthcare'
import { CalendarCheck, CircleCheck, HeartPulse, Hospital, Pencil, Stethoscope, UserPlus, Wallet } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { api, photoUrl } from '../../api'
import { OnlineToggle } from '../../dashboard'
import { fs } from '../../theme'
import { Thumb, useNow } from '../../ui'
import { greeting, rupees } from './model'
import { colors, useAct } from './parts'

/** The blue behind the top of the first page. It goes on in `HomeHero`, which scrolls. */
export const HomeBackdrop = () => (
  <View style={[StyleSheet.absoluteFill, styles.blue]}>
    <StatusBar barStyle="light-content" />
  </View>
)

/** The clinic and the switch for taking bookings, always in reach. The switch moves at once and moves back when the server refuses. */
export function HomeHeader({ place, onChanged }: { place: OwnedPlaceDto; onChanged: () => Promise<void> }) {
  const now = useNow(60_000)
  const { act } = useAct()
  const [wanted, setWanted] = useState<boolean>()
  const isOn = wanted ?? place.isTakingBookings
  const isWaiting = place.status !== 'approved'
  const flip = async () => {
    setWanted(!isOn)
    await act(async () => {
      await api(`/healthcare/partner/places/${place.id}`, ownedPlaceSchema, { body: { isTakingBookings: !isOn }, method: 'PATCH' })
      await onChanged()
    })
    setWanted(undefined)
  }
  return (
    <View style={styles.header}>
      <Thumb icon={Hospital} image={photoUrl(place.photos[0] ?? '')} radius={23} size={46} />
      <View style={styles.fill}>
        <NativeText style={styles.hello}>{greeting(now)}</NativeText>
        <NativeText accessibilityRole="header" numberOfLines={1} style={styles.place}>{place.name}</NativeText>
      </View>
      <OnlineToggle disabled={isWaiting || wanted !== undefined} onPress={() => void flip()} state={isWaiting ? 'waiting' : isOn ? 'on' : 'off'} />
    </View>
  )
}

const dropped = ['cancelled', 'declined', 'expired', 'awaiting_payment', 'requested']
/** Today in numbers. `earnedPaise` is after commission, for visits that are finished. A tap opens the history. */
export function HomeHero({ place, list, earnedPaise, onHistory }: { place: OwnedPlaceDto; list: AppointmentDto[] | undefined; earnedPaise: number | undefined; onHistory: () => void }) {
  const planned = list?.filter(({ status }) => !dropped.includes(status))
  const toCollect = planned?.reduce((sum, { duePaise }) => sum + duePaise, 0) ?? 0
  const state =
    place.status !== 'approved' ? 'Patients can book once an admin approves the clinic.'
    : !place.isTakingBookings ? 'You are offline. Patients cannot book you now.'
    : place.autoConfirm ? 'Free times are confirmed by themselves.'
    : 'You answer every booking yourself.'
  return (
    <View style={[styles.hero, styles.blue]}>
      <View>
        <NativeText style={styles.label}>Today</NativeText>
        <NativeText style={styles.state}>{state}</NativeText>
      </View>
      <Pressable accessibilityHint="Opens history and earnings" accessibilityRole="button" onPress={onHistory} style={({ pressed }) => [styles.stats, pressed && styles.pressed]}>
        <Stat icon={CalendarCheck} label="Appointments" value={planned && String(planned.length)} />
        <View style={styles.rule} />
        <Stat icon={CircleCheck} label="Finished" value={planned && String(planned.filter(({ status }) => status === 'completed').length)} />
        <View style={styles.rule} />
        <Stat icon={Wallet} label="Earned" value={earnedPaise === undefined ? undefined : rupees(earnedPaise)} />
      </Pressable>
      {toCollect > 0 && <NativeText style={styles.state}>{rupees(toCollect)} still to collect from patients today</NativeText>}
    </View>
  )
}
const Stat = ({ icon: Icon, label, value = '–' }: { icon: LucideIcon; label: string; value?: string | undefined }) => (
  <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.stat}>
    <NativeText adjustsFontSizeToFit numberOfLines={1} style={styles.statValue}>{value}</NativeText>
    <View style={styles.statName}>
      <Icon color={colors.white} size={13} />
      <NativeText numberOfLines={1} style={styles.statLabel}>{label}</NativeText>
    </View>
  </View>
)

/** The white card over the lower edge of the blue. */
export const QuickActions = ({ onOpen }: { onOpen: (page: 'addDoctor' | 'addService' | 'doctors' | 'edit') => void }) => (
  <View style={styles.actions}>
    <Action icon={UserPlus} label="Add doctor" onPress={() => onOpen('addDoctor')} />
    <Action icon={HeartPulse} label="Add service" onPress={() => onOpen('addService')} />
    <Action icon={Stethoscope} label="My doctors" onPress={() => onOpen('doctors')} />
    <Action icon={Pencil} label="My clinic" onPress={() => onOpen('edit')} />
  </View>
)
const Action = ({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) => (
  <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
    <View style={styles.actionIcon}><Icon color={colors.primary} size={21} /></View>
    <NativeText maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.actionText}>{label}</NativeText>
  </Pressable>
)

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  pressed: { opacity: 0.6 },
  blue: { backgroundColor: colors.primary },
  header: { alignItems: 'center', flexDirection: 'row', gap: 11, paddingBottom: 12 },
  hello: { color: '#DCE8FF', fontSize: fs.secondary, fontWeight: '600' },
  place: { color: colors.white, fontSize: 18, fontWeight: '800' },

  // From edge to edge of the page, whose content has a padding of 16.
  hero: { borderBottomLeftRadius: 28, borderBottomRightRadius: 28, gap: 18, marginHorizontal: -16, marginTop: -16, paddingBottom: 62, paddingHorizontal: 20, paddingTop: 10 },
  label: { color: colors.white, fontSize: 24, fontWeight: '800' },
  state: { color: '#DCE8FF', fontSize: fs.body, marginTop: 2 },
  stats: { alignItems: 'center', flexDirection: 'row' },
  stat: { alignItems: 'center', flex: 1, gap: 4 },
  statValue: { color: colors.white, fontSize: 23, fontVariant: ['tabular-nums'], fontWeight: '800' },
  statName: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  statLabel: { color: '#DCE8FF', fontSize: fs.secondary, fontWeight: '600' },
  rule: { backgroundColor: 'rgba(255,255,255,0.3)', height: 34, width: 1 },

  actions: { backgroundColor: colors.surface, borderRadius: 22, boxShadow: '0px 6px 18px rgba(11, 71, 184, 0.1)', flexDirection: 'row', marginTop: -54, paddingHorizontal: 6, paddingVertical: 14 },
  action: { alignItems: 'center', flex: 1, gap: 7 },
  actionIcon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
  actionText: { color: colors.text, fontSize: fs.secondary, fontWeight: '600' },
})
