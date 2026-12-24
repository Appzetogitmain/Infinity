import { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Button } from '../../ui'
import { showDate, showDay, showTime, timesOf } from './model'
import { Chip, Chips, Sheet, box, icons } from './parts'

const DAY = 86_400_000

/** Chooses a day and a quarter hour. */
export function WhenSheet({ title, earliest, days, value, onPick, onClose }: { title: string; earliest: Date; days: number; value: Date | undefined; onPick: (at: Date) => void; onClose: () => void }) {
  const [at, setAt] = useState(value && value >= earliest ? value : earliest)
  const choices = Array.from({ length: days + 1 }, (_, i) => new Date(earliest.getTime() + i * DAY))
  const times = timesOf(at, earliest)
  return (
    <Sheet
      footer={
        <Button
          icon={icons.check}
          label={showDate(at)}
          onPress={() => {
            onPick(at)
            onClose()
          }}
        />
      }
      onClose={onClose}
      title={title}
    >
      <View style={styles.wide}>
        <Chips>
          {choices.map((day) => (
            <Chip key={day.getTime()} label={showDay(day)} on={showDay(day) === showDay(at)} onPress={() => setAt(sameTime(day, at, earliest))} />
          ))}
        </Chips>
      </View>
      <View style={[box.row, styles.times]}>
        {times.map((time) => (
          <Chip key={time.getTime()} label={showTime(time)} on={time.getTime() === at.getTime()} onPress={() => setAt(time)} />
        ))}
      </View>
    </Sheet>
  )
}

/** Keeps the chosen hour on another day, when that is still possible. */
function sameTime(day: Date, at: Date, earliest: Date) {
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate(), at.getHours(), at.getMinutes())
  return next < earliest ? earliest : next
}

const styles = StyleSheet.create({ wide: { marginHorizontal: 16 }, times: { flexWrap: 'wrap' } })
