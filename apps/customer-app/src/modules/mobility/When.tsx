import { useState } from 'react'
import { View } from 'react-native'
import { showDay, showTime, timesOf } from './model'
import { Chip, Chips, Choice, Sheet, Words, box } from './parts'

const DAY = 86_400_000

/** The days next to each other, and below them the times of one day. */
export function Slots({
  earliest,
  days,
  value,
  onPick,
  isHalfHours = false,
}: {
  earliest: Date
  days: number
  value: Date | undefined
  onPick: (at: Date) => void
  isHalfHours?: boolean
}) {
  const [chosen, setChosen] = useState(value)
  // The first day moves on when an earlier choice of the page changes.
  const day = chosen && chosen >= earliest ? chosen : earliest
  const choices = Array.from({ length: Math.max(1, days) }, (_, i) => new Date(earliest.getTime() + i * DAY))
  const times = timesOf(day, earliest).filter((time) => !isHalfHours || time.getMinutes() % 30 === 0)
  return (
    <>
      <Chips>
        {choices.map((one) => (
          <Chip key={showDay(one)} label={showDay(one)} on={showDay(one) === showDay(day)} onPress={() => setChosen(one)} />
        ))}
      </Chips>
      <View style={[box.row, box.wrap]}>
        {times.map((time) => (
          <Chip key={time.getTime()} label={showTime(time)} on={time.getTime() === value?.getTime()} onPress={() => onPick(time)} />
        ))}
      </View>
      {times.length === 0 && <Words>No times left on this day. Choose another day.</Words>}
    </>
  )
}

/** Chooses a day and a quarter hour. With `onNow` there is also "now". */
export function WhenSheet({
  title,
  onPick,
  onNow,
  onClose,
  ...slots
}: {
  title: string
  earliest: Date
  days: number
  value: Date | undefined
  onPick: (at: Date) => void
  onNow?: () => void
  onClose: () => void
}) {
  const close = (change: () => void) => () => {
    change()
    onClose()
  }
  return (
    <Sheet onClose={onClose} title={title}>
      {onNow && (
        <>
          <Choice on={!slots.value} onPress={close(onNow)} title="Pick me up now" />
          <Words>Or book for later. We start finding your driver a few minutes before the time.</Words>
        </>
      )}
      <Slots {...slots} onPick={(at) => close(() => onPick(at))()} />
    </Sheet>
  )
}
