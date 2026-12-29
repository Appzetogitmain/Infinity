import { Text as NativeText, View } from 'react-native'
import type { AppointmentDto } from '@shared/contracts/beauty'
import { House, Store, TriangleAlert } from 'lucide-react-native'
import { useNow } from '../../ui'
import { AlertPopup, popup as styles } from './AlertPopup'
import { Avatar } from './look'
import { dateOf, isLive, isWaiting, rupees, showDay, showTime, timeLeft } from './model'
import { colors } from './skin'

const reasons = ['Fully booked at this time', 'Staff not available', 'Salon is closed then', 'Service not available'] as const

/**
 * A new booking, over whatever page is open: who, when, what and how much. The owner slides to accept it, or rejects it
 * with a reason. One that the salon confirmed by itself needs no answer, but can still be refused.
 */
export function BookingPopup({ visit, more, withSalon, startWithReason, busy, onAccept, onReject, onView, onClose }: {
  visit: AppointmentDto
  /** How many others wait behind this one. */
  more: number
  /** The owner has more than one salon, so its name is shown. */
  withSalon: boolean
  startWithReason: boolean
  busy: boolean
  onAccept: () => Promise<boolean>
  onReject: (reason: string) => Promise<boolean>
  onView: () => void
  onClose: () => void
}) {
  const now = useNow(1000)
  const mustAnswer = isWaiting(visit)
  const today = dateOf(now)
  const day = dateOf(visit.startAt)
  const items = visit.items.filter(isLive)
  const left = mustAnswer && visit.answerBy ? timeLeft(visit.answerBy, now) : ''
  const isHome = visit.place === 'home'
  const Place = isHome ? House : Store
  const allergies = [...new Set(items.flatMap(({ allergyWarnings }) => allergyWarnings))]

  return (
    <AlertPopup
      acceptLabel={!mustAnswer ? undefined : visit.status === 'requested' ? 'Slide to accept' : 'Slide to accept the time'}
      busy={busy}
      left={left}
      onAccept={onAccept}
      onClose={onClose}
      onReject={onReject}
      onView={onView}
      reasons={reasons}
      rejectLabel="Reject booking"
      startWithReason={startWithReason}
      sub={`#${visit.number}${withSalon ? `, ${visit.salon.name}` : ''}${more > 0 ? `, ${more} more waiting` : ''}`}
      summary={
        <>
          <View style={styles.row}>
            <Avatar name={visit.customer.name} size={50} />
            <View style={styles.grow}>
              <NativeText numberOfLines={1} style={styles.name}>{visit.customer.name || 'Customer'}</NativeText>
              <View style={styles.place}>
                <Place color={colors.gold} size={14} />
                <NativeText numberOfLines={2} style={[styles.small, styles.grow]}>{isHome ? `At their home${visit.address ? `, ${[visit.address.line, visit.address.city].filter(Boolean).join(', ')}` : ''}` : 'At the salon'}</NativeText>
              </View>
            </View>
          </View>
          <View style={styles.when}>
            <NativeText style={styles.day}>{showDay(day, today)}</NativeText>
            <NativeText style={styles.time}>{showTime(visit.startAt)} to {showTime(visit.endAt)}</NativeText>
          </View>
        </>
      }
      title={!mustAnswer ? 'New booking' : visit.status === 'requested' ? 'New booking request' : 'New time asked'}
    >
      <View style={styles.items}>
        {items.map((item) => (
          <View key={item.id} style={styles.row}>
            <View style={styles.grow}>
              <NativeText style={styles.item}>{item.name}</NativeText>
              <NativeText style={styles.small}>{[item.option, ...item.addons].join(', ')}, with {item.staff.name}</NativeText>
            </View>
            <NativeText style={styles.item}>{rupees(item.pricePaise)}</NativeText>
          </View>
        ))}
        <View style={[styles.row, styles.total]}>
          <View style={styles.grow}>
            <NativeText style={styles.item}>Total</NativeText>
            <NativeText style={styles.small}>{visit.duePaise ? `${rupees(visit.duePaise)} to collect` : 'Paid online'}</NativeText>
          </View>
          <NativeText style={styles.amount}>{rupees(visit.totalPaise)}</NativeText>
        </View>
      </View>
      {allergies.length > 0 && (
        <View style={styles.warn}>
          <TriangleAlert color={colors.danger} size={16} />
          <NativeText style={styles.warnText}>Allergy: a service uses {allergies.join(', ')}.</NativeText>
        </View>
      )}
      {visit.note ? <NativeText style={styles.small}>Note: {visit.note}</NativeText> : null}
    </AlertPopup>
  )
}
