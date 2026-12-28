import { useCallback, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { appointmentSchema, slotListSchema } from '@shared/contracts/beauty'
import type { SlotDto, SlotListDto } from '@shared/contracts/beauty'
import { api } from '../../api'
import { newId } from '../../kit/format'
import { Chip, Chips, Failed, Footer, Header, Loading, Words, box, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, themed } from '../../ui'
import { gap } from './layout'
import { byDayPart, dateOf, monthsFrom, nextDays, showDay, showMonth, showTime, showWhen } from './model'
import { useAction, useBeauty } from './store'

/** The days that are shown. The server says when a day is too far ahead. */
const DAYS = 60
/** Weddings are planned long before. */
const LONG_DAYS = 540

/** Picks a day and then one of its free times. `load` must be stable (useCallback). */
export function TimePicker({ load, picked, onPick, isLong = false }: {
  load: (date: string) => Promise<SlotListDto>
  picked: SlotDto | undefined
  onPick: (slot: SlotDto | undefined) => void
  /** Far ahead: the month is chosen first. */
  isLong?: boolean
}) {
  const [today] = useState(() => dateOf(Date.now()))
  const [date, setDate] = useState(today)
  const days = nextDays(today, isLong ? LONG_DAYS : DAYS)
  const shown = isLong ? days.filter((day) => day.startsWith(date.slice(0, 7))) : days
  const pick = (day: string) => {
    setDate(day)
    onPick(undefined)
  }
  const loadDay = useCallback(() => load(date), [load, date])
  const { data, error, isLoading, reload } = useLoad(loadDay)
  return (
    <View style={gap}>
      <Words style={text.strong}>Choose a day</Words>
      {isLong && (
        <Chips>
          {monthsFrom(today, LONG_DAYS).map((month) => (
            <Chip key={month} label={showMonth(month)} on={date.startsWith(month)} onPress={() => pick(days.find((day) => day.startsWith(month))!)} />
          ))}
        </Chips>
      )}
      <Chips>
        {shown.map((day) => <Chip key={day} label={showDay(day, today)} on={day === date} onPress={() => pick(day)} />)}
      </Chips>
      {isLoading ? (
        <Loading />
      ) : !data ? (
        <Failed error={error ?? ''} onRetry={() => void reload()} />
      ) : data.slots.length ? (
        byDayPart(data.slots).map(([name, slots]) => (
          <View key={name} style={gap}>
            <Words style={text.small}>{name}</Words>
            <View style={styles.times}>
              {slots.map((slot) => <Chip key={slot.startAt} label={showTime(slot.startAt)} on={slot.startAt === picked?.startAt} onPress={() => onPick(slot)} />)}
            </View>
          </View>
        ))
      ) : (
        <Words>{data.emptyReason}</Words>
      )}
    </View>
  )
}

/** Another time for a visit that is confirmed. */
export function MovePage({ id, isLong }: { id: string; isLong: boolean }) {
  const { back } = useBeauty()
  const { busy, error, run } = useAction()
  const [slot, setSlot] = useState<SlotDto>()
  const [turn, setTurn] = useState(0)
  const [today] = useState(() => dateOf(Date.now()))
  const load = useCallback((date: string) => api(`/beauty/appointments/${id}/slots?date=${date}`, slotListSchema), [id])
  const move = async () => {
    if (await run(() => api(`/beauty/appointments/${id}/move`, appointmentSchema, { body: { startAt: slot!.startAt }, method: 'POST' }))) return back()
    setSlot(undefined)
    setTurn((now) => now + 1) // somebody may have taken it: ask again
  }
  return (
    <>
      <Header onBack={back} title="Choose another time" />
      <ScrollView contentContainerStyle={box.content}>
        <TimePicker isLong={isLong} key={turn} load={load} onPick={setSlot} picked={slot} />
      </ScrollView>
      <Footer problem={error}>
        <Button busy={busy} disabled={!slot} label={slot ? `Move to ${showWhen(slot.startAt, today)}` : 'Choose a time'} onPress={() => void move()} />
      </Footer>
    </>
  )
}

/** A free repair, such as a nail that broke within a few days. */
export function RepairPage({ itemId, service }: { itemId: string; service: string }) {
  const { back, reset } = useBeauty()
  const { busy, error, run } = useAction()
  const [key] = useState(newId)
  const [slot, setSlot] = useState<SlotDto>()
  const [turn, setTurn] = useState(0)
  const [today] = useState(() => dateOf(Date.now()))
  const load = useCallback((date: string) => api('/beauty/repairs/slots', slotListSchema, { body: { date, itemId }, method: 'POST' }), [itemId])
  const book = async () => {
    const worked = await run(async () => {
      const visit = await api('/beauty/repairs', appointmentSchema, { body: { itemId, startAt: slot!.startAt }, headers: { 'Idempotency-Key': key }, method: 'POST' })
      reset({ id: visit.id, name: 'visit' })
    })
    if (worked) return
    setSlot(undefined)
    setTurn((now) => now + 1)
  }
  return (
    <>
      <Header onBack={back} title="Free repair" />
      <ScrollView contentContainerStyle={box.content}>
        <Words>{service}: the salon repairs it for free.</Words>
        <TimePicker key={turn} load={load} onPick={setSlot} picked={slot} />
      </ScrollView>
      <Footer problem={error}>
        <Button busy={busy} disabled={!slot} label={slot ? `Book ${showWhen(slot.startAt, today)}` : 'Choose a time'} onPress={() => void book()} />
      </Footer>
    </>
  )
}

const styles = themed(() => ({ times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } }))
