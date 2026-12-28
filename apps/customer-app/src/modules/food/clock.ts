import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { Platform } from 'react-native'
import { f } from './parts'

/**
 * Opens the clock of the Android phone. `value` and the answer are "HH:MM".
 * False when there is none, as on an iPhone and in the browser preview: the page then shows times to tap.
 */
export function openClock(value: string, title: string, onDone: (value: string) => void) {
  if (Platform.OS !== 'android') return false
  const at = new Date()
  at.setHours(Number(value.slice(0, 2)), Number(value.slice(3)), 0, 0)
  DateTimePickerAndroid.open({
    display: 'clock',
    is24Hour: false,
    mode: 'time',
    negativeButton: { label: 'Cancel', textColor: f.sub },
    onValueChange: (_event, date) => onDone([date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':')),
    positiveButton: { label: 'Set time', textColor: f.red },
    title,
    value: at,
  })
  return true
}
