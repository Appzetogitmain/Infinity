import { Text as NativeText, View } from 'react-native'
import { genderNames, modeNames } from '@shared/contracts/healthcare'
import type { AppointmentDto } from '@shared/contracts/healthcare'
import { House, Stethoscope, Video } from 'lucide-react-native'
import { useNow } from '../../ui'
import { AlertPopup, popup as styles } from './AlertPopup'
import { customerNote, dateOf, rupees, showDay, showTime, timeLeft } from './model'
import { Avatar, colors } from './parts'

const reasons = ['Fully booked at this time', 'Doctor not available', 'Clinic is closed then', 'Service not available'] as const
const icons = { audio: Video, chat: Video, checkup: Stethoscope, clinic: Stethoscope, home: House, video: Video } as const

/**
 * A new booking, over whatever page is open: who, when, what and how much. The owner slides to accept it, or rejects it
 * with a reason. One that the clinic confirmed by itself needs no answer, but can still be refused.
 */
export function BookingPopup({ one, more, withPlace, startWithReason, busy, onAccept, onReject, onView, onClose }: {
  one: AppointmentDto
  /** How many others wait behind this one. */
  more: number
  /** The owner has more than one clinic, so its name is shown. */
  withPlace: boolean
  startWithReason: boolean
  busy: boolean
  onAccept: () => Promise<boolean>
  onReject: (reason: string) => Promise<boolean>
  onView: () => void
  onClose: () => void
}) {
  const now = useNow(1000)
  const mustAnswer = one.status === 'requested'
  const Mode = icons[one.mode]
  return (
    <AlertPopup
      acceptLabel={mustAnswer ? 'Slide to accept' : undefined}
      busy={busy}
      left={mustAnswer && one.answerBy ? timeLeft(one.answerBy, now) : ''}
      onAccept={onAccept}
      onClose={onClose}
      onReject={onReject}
      onView={onView}
      reasons={reasons}
      rejectLabel="Reject booking"
      startWithReason={startWithReason}
      sub={`#${one.number}${withPlace ? `, ${one.place.name}` : ''}${more > 0 ? `, ${more} more waiting` : ''}`}
      summary={
        <>
          <View style={styles.row}>
            <Avatar name={one.patient.name} size={50} />
            <View style={styles.grow}>
              <NativeText numberOfLines={1} style={styles.name}>{one.patient.name}</NativeText>
              <View style={styles.place}>
                <Mode color={colors.primary} size={14} />
                <NativeText numberOfLines={2} style={[styles.small, styles.grow]}>{modeNames[one.mode]}, {one.patient.age} years{one.patient.gender ? `, ${genderNames[one.patient.gender]}` : ''}</NativeText>
              </View>
              {one.customer ? <NativeText style={[styles.small, one.customer.missed > 0 && { color: '#C81E1E' }]}>{customerNote(one.customer)}</NativeText> : null}
            </View>
          </View>
          <View style={styles.when}>
            <NativeText style={styles.day}>{showDay(dateOf(one.startAt), dateOf(now))}</NativeText>
            <NativeText style={styles.time}>{showTime(one.startAt)} to {showTime(one.endAt)}</NativeText>
          </View>
        </>
      }
      title={mustAnswer ? 'New booking request' : 'New booking'}
    >
      <View style={styles.items}>
        <View>
          <NativeText style={styles.item}>{one.title}</NativeText>
          {one.doctor ? <NativeText style={styles.small}>{one.doctor.qualification}</NativeText> : null}
        </View>
        {one.address ? <NativeText style={styles.small}>{[one.address.line, one.address.landmark, one.address.city].filter(Boolean).join(', ')}</NativeText> : null}
        <View style={[styles.row, styles.total]}>
          <View style={styles.grow}>
            <NativeText style={styles.item}>Total</NativeText>
            <NativeText style={styles.small}>{one.duePaise > 0 ? `${rupees(one.duePaise)} to collect` : one.paidPaise > 0 ? 'Paid online' : 'Nothing to pay'}</NativeText>
          </View>
          <NativeText style={styles.amount}>{rupees(one.feePaise)}</NativeText>
        </View>
      </View>
    </AlertPopup>
  )
}
