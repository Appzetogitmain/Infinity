import { useCallback, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { appointmentSchema, bookVisitSchema, slotListSchema } from '@shared/contracts/beauty'
import type { SalonDto, ServiceCategory, SlotDto } from '@shared/contracts/beauty'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { BillCard, Chip, Chips, Field, Footer, Header, Option, Words, box, text } from '../../kit/parts'
import { payOnline } from '../../kit/pay'
import { Button } from '../../ui'
import { dateOf, nameOf, showWhen, toItem } from './model'
import type { Choice } from './model'
import { useAction, useBeauty } from './store'
import { TimePicker } from './Times'

const skins = [['', 'Not sure'], ['normal', 'Normal'], ['dry', 'Dry'], ['oily', 'Oily'], ['combination', 'Combination'], ['sensitive', 'Sensitive']] as const

/** The time, a few questions about health, and how to pay. */
export function BookPage({ salon, picks }: { salon: SalonDto; picks: Choice[] }) {
  const { back, reset, user } = useBeauty()
  const { busy, error, run } = useAction()
  const [today] = useState(() => dateOf(Date.now()))
  const [slot, setSlot] = useState<SlotDto>()
  const [turn, setTurn] = useState(0)
  const [health, setHealth] = useState({ allergies: '', pastColour: '', recentTreatments: '', skinType: '' as (typeof skins)[number][0] })
  const [note, setNote] = useState('')
  const [isForChild, setChild] = useState(false)
  const [adultPresent, setAdult] = useState(false)
  const [mayKeepNotes, setKeep] = useState(false)
  const [payBy, setPayBy] = useState<'online' | 'salon'>('salon')
  /** The same booking sent again has the same key, so it is never booked twice. */
  const sent = useRef({ body: '', key: '' })
  const has = (...kinds: ServiceCategory[]) => picks.some(({ service }) => kinds.includes(service.category))

  const load = useCallback(
    (date: string) => api('/beauty/slots/search', slotListSchema, { body: { date, items: picks.map(toItem), salonId: salon.id }, method: 'POST' }),
    [picks, salon.id]
  )

  const book = async () => {
    if (!slot) return
    const worked = await run(async () => {
      if (isForChild && !adultPresent) throw new Error('An adult must be with the child.')
      const body = bookVisitSchema.parse({
        adultPresent, health, isForChild, items: picks.map(toItem), mayKeepNotes, note, payBy, salonId: salon.id,
        expectedTotalPaise: slot.totalPaise,
        startAt: slot.startAt,
      })
      const text = JSON.stringify(body)
      if (sent.current.body !== text) sent.current = { body: text, key: newId() }
      const visit = await api('/beauty/appointments', appointmentSchema, { body, headers: { 'Idempotency-Key': sent.current.key }, method: 'POST' })
      // The time is held. A payment that is not finished can be tried again on the page of the visit.
      if (visit.status === 'awaiting_payment') await payOnline(visit.id, user.phone).catch(() => {})
      reset({ id: visit.id, name: 'visit' })
    })
    if (worked || (isForChild && !adultPresent)) return
    setSlot(undefined)
    setTurn((now) => now + 1) // the time or the price may have changed: ask again
  }

  return (
    <>
      <Header onBack={back} title={salon.name} />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          {picks.map((pick) => (
            <View key={pick.service.id}>
              <Words style={text.strong}>{pick.service.name}</Words>
              <Words>{nameOf(pick)} · {pick.staff?.name ?? 'Anyone who is free'}</Words>
            </View>
          ))}
        </View>
        <TimePicker key={turn} load={load} onPick={setSlot} picked={slot} />
        {slot && (
          <>
            <View style={box.card}>
              <Words style={text.strong}>For your safety</Words>
              <Field label="Allergies (leave empty for none)" maxLength={300} onChangeText={(allergies) => setHealth({ ...health, allergies })} placeholder="Latex, ammonia" value={health.allergies} />
              {has('skin', 'makeup') && (
                <>
                  <Words style={text.small}>Skin type</Words>
                  <Chips>
                    {skins.map(([id, label]) => <Chip key={label} label={label} on={health.skinType === id} onPress={() => setHealth({ ...health, skinType: id })} />)}
                  </Chips>
                  <Field label="Laser, peel or strong products lately?" maxLength={300} onChangeText={(recentTreatments) => setHealth({ ...health, recentTreatments })} value={health.recentTreatments} />
                </>
              )}
              {has('hair', 'hair_treatment') && <Field label="Hair colour or henna in the last months?" maxLength={300} onChangeText={(pastColour) => setHealth({ ...health, pastColour })} value={health.pastColour} />}
              <Option label="This visit is for a child" on={isForChild} onPress={() => setChild(!isForChild)} role="checkbox" />
              {isForChild && <Option label="An adult will be there" on={adultPresent} onPress={() => setAdult(!adultPresent)} role="checkbox" />}
              <Option label="The salon may keep notes about my hair, skin and style" on={mayKeepNotes} onPress={() => setKeep(!mayKeepNotes)} role="checkbox" />
              <Field label="Note for the salon (optional)" maxLength={500} multiline onChangeText={setNote} value={note} {...(has('spa') ? { placeholder: 'Soft or firm pressure, or parts to leave out' } : {})} />
            </View>
            {slot.totalPaise > 0 && (
              <View accessibilityRole="radiogroup" style={box.card}>
                <Words style={text.strong}>How do you want to pay?</Words>
                <Option label="At the salon" on={payBy === 'salon'} onPress={() => setPayBy('salon')} role="radio" />
                <Option label="Online now" on={payBy === 'online'} onPress={() => setPayBy('online')} role="radio" />
              </View>
            )}
            <BillCard lines={[]} total={payBy === 'online' ? 'To pay now' : 'To pay at the salon'} totalPaise={slot.totalPaise} />
          </>
        )}
      </ScrollView>
      <Footer problem={error}>
        <Button
          busy={busy}
          disabled={!slot}
          label={slot ? `Book ${showWhen(slot.startAt, today)} · ${rupees(slot.totalPaise)}` : 'Choose a time'}
          onPress={() => void book()}
        />
      </Footer>
    </>
  )
}
