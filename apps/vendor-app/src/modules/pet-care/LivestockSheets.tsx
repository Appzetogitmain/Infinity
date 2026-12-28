import { useState } from 'react'
import { farmRefusals, finishFarmSchema, treatmentInputSchema } from '@shared/contracts/pet-care/livestock'
import type { FarmRefusal, FarmVisitDto } from '@shared/contracts/pet-care/livestock'
import { Button, Choices, Input, Sheet, Text } from '../../ui'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { newId } from './livestockFarm'
import { addDays, dayInForm, maskClock, maskDate, rupees, showDay, toCount, toDay, today } from './model'
import { Check } from './parts'

const date = { keyboardType: 'number-pad', maxLength: 10, placeholder: 'DD/MM/YYYY' } as const
/** "09:30" in India, for a form. */
const clockOf = (at: string) => new Date(Date.parse(at) + 330 * 60_000).toISOString().slice(11, 16)
type Issues = readonly { path: PropertyKey[]; message: string }[]
/** The first problem of each field. Inside a medicine the last name is the field. */
const wrongOf = (issues: Issues) => Object.fromEntries([...issues].reverse().map(({ path, message }) => [String(path.at(-1) ?? 'all'), message])) as Record<string, string>

/** The owner asked for a day and a part of it, or for as soon as possible. The vet gives the exact time. */
export function ConfirmSheet({ visit: { wish, suggestedAt, travelMinutes }, onClose, onSend }: SheetProps & { visit: FarmVisitDto }) {
  const first = suggestedAt ?? new Date().toISOString()
  const [time, setTime] = useState(() => clockOf(first))
  const [day, setDay] = useState(() => wish?.day ?? today(new Date(first)))
  const { busy, problem, send } = useSend(onSend, onClose)
  const save = () => {
    const at = /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? new Date(`${day}T${time}:00+05:30`) : undefined
    send(at ? { startsAt: at.toISOString() } : {}, !at ? { startsAt: 'Write the time as hours:minutes, such as 09:30.' } : at.getTime() <= Date.now() ? { startsAt: 'This time is over.' } : {})
  }
  return (
    <Sheet onClose={onClose} title="When will you be there?">
      {wish ? <Text>The owner asked for {showDay(wish.day)}, in the {wish.part}.</Text> : <Text>The owner asked for a visit as soon as possible, within 24 hours.</Text>}
      <Text tone="muted">You need about {travelMinutes} minutes to get there. This is an estimate.</Text>
      {!wish && <Choices label="Day" onPress={setDay} options={[[today(), 'Today'], [addDays(today(), 1), 'Tomorrow']] as const} value={day} />}
      <Input keyboardType="number-pad" label="Time, 24 hours" maxLength={5} onChangeText={(next) => setTime(maskClock(next))} placeholder="09:30" value={time} />
      {problem('startsAt', 'all')}
      <Button busy={busy} label="Accept" onPress={save} />
    </Sheet>
  )
}

const refusalOptions = farmRefusals.map((reason) => [reason, { cannot_help: 'I cannot help here', not_safe: 'It is not safe' }[reason]] as const)
export function RefuseSheet({ keptPaise, onClose, onSend }: SheetProps & { keptPaise: number }) {
  const [reason, setReason] = useState<FarmRefusal>()
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="It cannot be done">
      <Choices label="Why" onPress={setReason} options={refusalOptions} value={reason} />
      {problem('reason')}
      {reason && <Text tone="muted">The visit ends. {reason === 'not_safe' ? `Of what was paid, you keep the visit and travel fees of ${rupees(keptPaise)}. The rest goes back to the owner.` : 'The owner gets everything back.'}</Text>}
      <Input label="What the owner should know" maxLength={300} multiline onChangeText={setNote} value={note} />
      {problem('note', 'all')}
      <Button busy={busy} label="End the visit" onPress={() => send({ note, reason }, { ...(reason ? {} : { reason: 'Choose a reason.' }), ...(note.trim().length < 3 ? { note: 'Tell the owner why.' } : {}) })} tone="danger" />
    </Sheet>
  )
}

const GROUP = ' group'
const OTHER = ' other'
/** One treatment, of an animal or of the group. The waiting period has to be said, also when there is none. */
export function TreatmentSheet({ tags, onClose, onSend }: { tags: readonly string[]; onClose: () => void; onSend: (body: object, id: string) => Promise<unknown> }) {
  // Made once, so that a second tap is the same note.
  const [clientId] = useState(newId)
  const [who, setWho] = useState(tags.length ? '' : GROUP)
  const [values, setValues] = useState({ animal: '', dose: '', finding: '', courseDays: '1', meatDays: '', medicine: '', milkDays: '', treatment: '' })
  const [hasMedicine, setHasMedicine] = useState(false)
  const [waits, setWaits] = useState<'yes' | 'no'>()
  const { busy, problem, send } = useSend((body) => onSend(body, clientId), onClose)
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => setValues((now) => ({ ...now, [name]: next }))} />
  )
  const number = { keyboardType: 'number-pad', maxLength: 3 } as const
  const days = (text: string) => (text.trim() ? toCount(text) : 0)
  const courseDays = toCount(values.courseDays)
  const until = (text: string) => addDays(today(), (courseDays || 1) - 1 + (days(text) ?? 0))
  const save = () => {
    const animal = who === GROUP ? '' : who === OTHER ? values.animal : who
    const checked = treatmentInputSchema.safeParse({
      animal, clientId, finding: values.finding, madeAt: new Date().toISOString(), treatment: values.treatment,
      medicine: hasMedicine ? { courseDays, dose: values.dose, name: values.medicine, waiting: waits === 'yes' ? { meatDays: days(values.meatDays) ?? -1, milkDays: days(values.milkDays) ?? -1 } : waits === 'no' ? null : undefined } : null,
    })
    const wrong = {
      ...(checked.success ? {} : wrongOf(checked.error.issues)),
      ...(who === '' || (who === OTHER && !values.animal.trim()) ? { animal: 'Choose the animal, or the whole group.' } : {}),
      ...(hasMedicine && !waits ? { waiting: 'Say if there is a waiting period.' } : {}),
    }
    send(checked.success ? checked.data : {}, wrong)
  }
  return (
    <Sheet onClose={onClose} title="Add a treatment">
      <Choices label="Which animal" onPress={setWho} options={[[GROUP, 'The whole group'], ...tags.map((tag) => [tag, tag] as const), [OTHER, 'Another one']]} value={who} />
      {who === OTHER && field('animal', 'Tag number or name', { maxLength: 80 })}
      {problem('animal')}
      {field('finding', 'What you found', { maxLength: 2000, multiline: true })}
      {field('treatment', 'What you did', { maxLength: 2000, multiline: true })}
      {problem('finding', 'treatment')}
      <Check label="I gave or wrote a medicine" onChange={setHasMedicine} value={hasMedicine} />
      {hasMedicine && (
        <>
          {field('medicine', 'Medicine', { maxLength: 120 })}
          {problem('name')}
          {field('dose', 'Dose', { maxLength: 200, placeholder: '10 ml, twice a day' })}
          {problem('dose')}
          {field('courseDays', 'For how many days, from today', number)}
          {problem('courseDays')}
          <Choices label="Waiting period before milk, eggs or meat are sold" onPress={setWaits} options={[['yes', 'There is one'], ['no', 'No waiting period']] as const} value={waits} />
          {waits === 'yes' && field('milkDays', 'Days for milk or eggs, after the last dose', number)}
          {waits === 'yes' && field('meatDays', 'Days for meat, after the last dose', number)}
          {waits === 'yes' && days(values.milkDays) ? <Text>No milk or eggs for sale until {showDay(until(values.milkDays))}</Text> : null}
          {waits === 'yes' && days(values.meatDays) ? <Text>No meat for sale until {showDay(until(values.meatDays))}</Text> : null}
          {problem('waiting', 'milkDays', 'meatDays')}
        </>
      )}
      <Text size="caption" tone="muted">A saved treatment cannot be changed. The owner sees it with your name and registration.</Text>
      {problem('all')}
      <Button busy={busy} label="Save the treatment" onPress={save} />
    </Sheet>
  )
}

export function FinishSheet({ noteCount, isRegistered, onClose, onSend }: SheetProps & { noteCount: number; isRegistered: boolean }) {
  const [advice, setAdvice] = useState('')
  const [followUp, setFollowUp] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  const save = () => {
    const followUpOn = followUp ? toDay(followUp) : null
    const checked = finishFarmSchema.safeParse({ advice, at: new Date().toISOString(), followUpOn })
    send(checked.success ? checked.data : {}, {
      ...(checked.success ? {} : wrongOf(checked.error.issues)),
      ...(followUpOn === undefined ? { followUpOn: 'Write the day as day/month/year.' } : followUpOn && followUpOn < today() ? { followUpOn: 'This day is over.' } : {}),
    })
  }
  return (
    <Sheet onClose={onClose} title="Finish the visit">
      {noteCount === 0 && <Text tone="danger">You have not written a treatment. After the end no new one can be added.</Text>}
      {isRegistered && <Input label="Advice for the owner (optional)" maxLength={2000} multiline onChangeText={setAdvice} value={advice} />}
      {problem('advice')}
      <Input {...date} label="Next visit (optional)" onChangeText={(next) => setFollowUp(maskDate(next))} value={followUp} />
      <Choices label="Or in" onPress={(days) => setFollowUp(dayInForm(addDays(today(), Number(days))))} options={[['7', '1 week'], ['14', '2 weeks'], ['30', '1 month']] as const} value={undefined} />
      {problem('followUpOn', 'all')}
      <Button busy={busy} label="Finish" onPress={save} />
    </Sheet>
  )
}
