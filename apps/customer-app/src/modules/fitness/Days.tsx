import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { Icon, Label } from '../../ui'
import { addDays, calendarWeeks, dayParts, daysFrom, fullDay, monthOf, today } from './model'
import { box, icons, Press, Sheet, v } from './parts'

const STRIP = 14

/** The month, a strip of days to choose from, and a calendar for the days further away. */
export function Days({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const [now] = useState(() => today())
  const [isOpen, setIsOpen] = useState(false)
  // A day that was chosen in the calendar beyond the strip starts a strip of its own.
  const first = day < addDays(now, STRIP) ? now : day
  const [wide, setWide] = useState(0)
  return (
    <View style={styles.block}>
      <View style={box.between}>
        <Label accessibilityRole="header" style={styles.month}>{monthOf(day)}</Label>
        <Press accessibilityLabel="Open the calendar" hitSlop={10} onPress={() => setIsOpen(true)}>
          <Icon size={25} source={icons.calendar} tint={v.text} />
        </Press>
      </View>
      <ScrollView horizontal key={first} onLayout={(event) => setWide(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={false}>
        {/* Seven days fill the width of the page. */}
        {wide > 0 && daysFrom(first, STRIP).map((one, i) => {
          const [weekday, date] = dayParts(one)
          const isOn = one === day
          return (
            <View key={one} style={[styles.cell, i > 0 && styles.line, { width: wide / 7 }]}>
              <Press
                accessibilityLabel={fullDay(one)}
                accessibilityState={{ selected: isOn }}
                onPress={() => onChange(one)}
                style={[styles.day, isOn && styles.dayOn]}
              >
                <Label style={[styles.weekday, isOn && styles.on]}>{weekday}</Label>
                <Label style={[styles.date, isOn && styles.on]}>{date}</Label>
              </Press>
            </View>
          )
        })}
      </ScrollView>
      {isOpen && (
        <Sheet onClose={() => setIsOpen(false)} title="Choose a day">
          <View style={styles.week}>
            {calendarWeeks(now)[0]!.map((one) => <Label key={one} style={styles.head}>{dayParts(one)[0]}</Label>)}
          </View>
          {calendarWeeks(now).map((week) => (
            <View key={week[0]} style={styles.week}>
              {week.map((one) => {
                const isOn = one === day
                const isPast = one < now
                return (
                  <View key={one} style={styles.box}>
                    <Press
                      accessibilityLabel={fullDay(one)}
                      accessibilityState={{ disabled: isPast, selected: isOn }}
                      disabled={isPast}
                      onPress={() => {
                        onChange(one)
                        setIsOpen(false)
                      }}
                      style={[styles.pick, one === now && styles.pickNow, isOn && styles.dayOn]}
                    >
                      <Label style={[styles.pickText, isPast && styles.past, isOn && styles.on]}>{dayParts(one)[1]}</Label>
                    </Press>
                  </View>
                )
              })}
            </View>
          ))}
        </Sheet>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: 12 },
  month: { color: v.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  cell: { justifyContent: 'center', paddingHorizontal: 2 },
  line: { borderLeftColor: v.line, borderLeftWidth: 1 },
  day: { alignItems: 'center', borderRadius: 13, gap: 3, paddingVertical: 9 },
  dayOn: { backgroundColor: v.teal },
  weekday: { color: v.sub, fontSize: 13, fontWeight: '600' },
  date: { color: v.text, fontSize: 19, fontWeight: '700' },
  on: { color: v.white },
  week: { flexDirection: 'row' },
  head: { color: v.sub, fontSize: 12, fontWeight: '700', textAlign: 'center', width: '14.28%' },
  box: { alignItems: 'center', width: '14.28%' },
  pick: { alignItems: 'center', borderRadius: 13, height: 42, justifyContent: 'center', width: 42 },
  pickNow: { borderColor: v.teal, borderWidth: 1.5 },
  pickText: { color: v.text, fontSize: 16, fontWeight: '700' },
  past: { color: '#C9CDD3' },
})
