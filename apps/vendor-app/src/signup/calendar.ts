import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { Platform } from 'react-native'
import { colors } from '../theme'

/** True where the phone's own calendar can be opened. Elsewhere, as in the browser preview, the day is typed. */
export const hasCalendar = Platform.OS === 'android'

/** Opens the calendar of the phone. `value` and the answer are "2027-03-31"; `value` may be empty. */
export function openCalendar(value: string, onDone: (day: string) => void) {
  const now = new Date()
  const [year = now.getFullYear(), month = now.getMonth() + 1, day = now.getDate()] = value ? value.split('-').map(Number) : []
  DateTimePickerAndroid.open({
    minimumDate: now,
    mode: 'date',
    negativeButton: { label: 'Cancel', textColor: colors.textSecondary },
    onValueChange: (_event, date) =>
      onDone([date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')),
    positiveButton: { label: 'Set date', textColor: colors.accent },
    value: new Date(year, month - 1, day),
  })
}
