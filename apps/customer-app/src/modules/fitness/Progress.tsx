import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { activityLevels, experiences, goals, measurementInputSchema, profileSchema, progressSchema } from '@shared/contracts/fitness/services'
import type { ProgressDto } from '@shared/contracts/fitness/services'
import { api } from '../../api'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { fullDay, gramsOf, monthOf, plural, today } from './model'
import { Body, box, Btn, Chip, Failed, Field, Header, icons, Loading, Notice, Option, SectionHead, Sheet, text, v, Words } from './parts'
import { useFitness } from './store'

const fetchProgress = () => api('/fitness/progress', progressSchema)
const kg = (grams: number) => `${grams / 1000} kg`

/** Bars for the weight or the visits. Each says its value, so the picture is not the only way to read it. */
function Bars({ items, isWeight = false }: { isWeight?: boolean; items: readonly { key: string; label: string; value: number; name: string }[] }) {
  const top = Math.max(...items.map(({ value }) => value))
  const low = Math.min(...items.map(({ value }) => value))
  // A small change must look small: visits start at zero, and weights well below the lowest one.
  const base = isWeight ? low * 0.85 : 0
  const height = (value: number) => 12 + ((value - base) / Math.max(top - base, 1)) * 68
  return (
    <View style={styles.bars}>
      {items.map(({ key, label, value, name }) => (
        <View accessibilityLabel={`${name}: ${label}`} accessible key={key} style={styles.column}>
          <Label style={styles.value}>{label}</Label>
          <View style={[styles.bar, { height: height(value) }]} />
          <Label style={styles.name}>{name}</Label>
        </View>
      ))}
    </View>
  )
}

/** Goals, body values and visits. Private: a venue reads them only while the customer shares them. */
export function Progress() {
  const { back } = useFitness()
  const { data, error, reload, change } = useProgress()
  const [sheet, setSheet] = useState<'profile' | 'value'>()
  const [problem, setProblem] = useState('')
  if (!data) {
    return (
      <>
        <Header onBack={back} title="My progress" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const act = (work: Promise<ProgressDto>) => {
    setProblem('')
    work.then(change).catch((e: unknown) => setProblem(messageOf(e)))
  }
  const { profile, measurements, shares, visits, sessionsDone } = data
  const weights = measurements.filter(({ weightGrams }) => weightGrams !== null)
  const first = weights[0]?.weightGrams
  const last = weights.at(-1)?.weightGrams
  return (
    <>
      <Header onBack={back} title="My progress" />
      <Body>
        <View style={box.card}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{profile.goals.join(', ') || 'What do you want to reach?'}</Label>
          <Words>{[profile.heightCm ? `${profile.heightCm} cm` : '', profile.targetGrams ? `target ${kg(profile.targetGrams)}` : '', profile.activityLevel && `${profile.activityLevel} activity`, profile.experience].filter(Boolean).join(' · ') || 'Everything here is optional.'}</Words>
          <Btn label="Change my goals" onPress={() => setSheet('profile')} tone="plain" />
        </View>
        <View style={box.between}>
          <Words>{plural(sessionsDone, 'session')} attended</Words>
          {first && last ? <Words>{kg(first)} at the start, {kg(last)} now</Words> : null}
        </View>
        {weights.length > 1 && (
          <>
            <SectionHead title="Weight" />
            <Bars isWeight items={weights.slice(-6).map((one) => ({ key: one.id, label: kg(one.weightGrams!), name: fullDay(one.day).replace(/ \d{4}$/, ''), value: one.weightGrams! }))} />
          </>
        )}
        {visits.length > 0 && (
          <>
            <SectionHead title="Visits each month" />
            <Bars items={visits.slice(-6).map(({ month, count }) => ({ key: month, label: String(count), name: monthOf(`${month}-01`).slice(0, 3), value: count }))} />
          </>
        )}
        <SectionHead title="Values and assessments" />
        <Btn label="Add a value" onPress={() => setSheet('value')} />
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {measurements.length === 0 && <Notice body="Write down your weight now and then, or let a coach do an assessment." icon={icons.receipt} title="Nothing yet" />}
        {[...measurements].reverse().map((one) => (
          <View key={one.id} style={box.card}>
            <View style={box.between}>
              <Label style={text.strong}>{fullDay(one.day)}</Label>
              <Words style={text.small}>{one.by === 'You' ? 'By you' : one.by}</Words>
            </View>
            <Words>{[one.weightGrams ? kg(one.weightGrams) : '', one.waistMm ? `waist ${one.waistMm / 10} cm` : '', one.bodyFatBps ? `${one.bodyFatBps / 100}% body fat` : ''].filter(Boolean).join(' · ')}</Words>
            {one.report !== '' && <Words>{one.report}</Words>}
            <Btn label="Delete" onPress={() => act(api(`/fitness/progress/measurements/${one.id}`, progressSchema, { method: 'DELETE' }))} tone="plain" />
          </View>
        ))}
        <SectionHead title="Who can see this" />
        <Words style={text.small}>Only you. Switch a venue on to let its trainers read this page and add assessments. Reception, accounts and Infinity staff do not see it. You can switch it off at any time.</Words>
        {shares.length === 0 && <Words>Venues show here once you have booked there.</Words>}
        {shares.map(({ venueId, name, isShared }) => (
          <Option key={venueId} label={name} on={isShared} onPress={() => act(api(`/fitness/progress/shares/${venueId}`, progressSchema, { body: { isShared: !isShared }, method: 'PUT' }))} role="checkbox" />
        ))}
      </Body>
      {sheet === 'profile' && <ProfileSheet onClose={() => setSheet(undefined)} onSaved={change} profile={profile} />}
      {sheet === 'value' && <ValueSheet onClose={() => setSheet(undefined)} onSaved={change} />}
    </>
  )
}

function useProgress() {
  const { data, error, reload } = useLoad(fetchProgress)
  // Every change answers with the whole page.
  const [newer, setNewer] = useState<ProgressDto>()
  return { change: setNewer, data: newer ?? data, error, reload }
}

function useSave(onSaved: (next: ProgressDto) => void, onClose: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (path: string, method: 'POST' | 'PUT', checked: { success: true; data: object } | { success: false; error: { issues: { message: string }[] } }) => {
    if (!checked.success) return setError(checked.error.issues[0]!.message)
    setBusy(true)
    try {
      onSaved(await api(path, progressSchema, { body: checked.data, method }))
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return { busy, error, save, setError }
}

function ProfileSheet({ profile, onClose, onSaved }: { profile: ProgressDto['profile']; onClose: () => void; onSaved: (next: ProgressDto) => void }) {
  const [height, setHeight] = useState(profile.heightCm ? String(profile.heightCm) : '')
  const [target, setTarget] = useState(profile.targetGrams ? String(profile.targetGrams / 1000) : '')
  const [chosen, setChosen] = useState(profile.goals)
  const [level, setLevel] = useState(profile.activityLevel)
  const [experience, setExperience] = useState(profile.experience)
  const { busy, error, save, setError } = useSave(onSaved, onClose)
  const send = () => {
    const targetGrams = gramsOf(target)
    if (targetGrams === undefined || (height && !/^\d{2,3}$/.test(height))) return setError('Enter numbers only, such as 172 and 64.5.')
    void save('/fitness/progress/profile', 'PUT', profileSchema.safeParse({ activityLevel: level, experience, goals: chosen, heightCm: height ? Number(height) : null, targetGrams }))
  }
  return (
    <Sheet footer={<Btn busy={busy} label="Save" onPress={send} />} onClose={onClose} title="My goals">
      <View style={styles.wrap}>
        {goals.map((goal) => <Chip key={goal} label={goal} on={chosen.includes(goal)} onPress={() => setChosen((now) => (now.includes(goal) ? now.filter((one) => one !== goal) : [...now, goal]))} />)}
      </View>
      <Field keyboardType="number-pad" label="Height in cm" maxLength={3} onChangeText={setHeight} value={height} />
      <Field keyboardType="decimal-pad" label="Target weight in kg" maxLength={5} onChangeText={setTarget} value={target} />
      <Label style={text.strong}>How active are you?</Label>
      <View style={styles.wrap}>{activityLevels.filter(Boolean).map((one) => <Chip key={one} label={one} on={one === level} onPress={() => setLevel(one === level ? '' : one)} />)}</View>
      <Label style={text.strong}>Training experience</Label>
      <View style={styles.wrap}>{experiences.filter(Boolean).map((one) => <Chip key={one} label={one} on={one === experience} onPress={() => setExperience(one === experience ? '' : one)} />)}</View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

function ValueSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (next: ProgressDto) => void }) {
  const [weight, setWeight] = useState('')
  const [waist, setWaist] = useState('')
  const [note, setNote] = useState('')
  const { busy, error, save, setError } = useSave(onSaved, onClose)
  const send = () => {
    const weightGrams = gramsOf(weight)
    const waistMm = gramsOf(waist)
    if (weightGrams === undefined || waistMm === undefined) return setError('Enter numbers only, such as 64.5.')
    // Centimetres have the same form as kilograms, a hundredth of the size.
    void save('/fitness/progress/measurements', 'POST', measurementInputSchema.safeParse({ day: today(), report: note, waistMm: waistMm === null ? null : waistMm / 100, weightGrams }))
  }
  return (
    <Sheet footer={<Btn busy={busy} label="Save" onPress={send} />} onClose={onClose} title="Today">
      <Field keyboardType="decimal-pad" label="Weight in kg" maxLength={5} onChangeText={setWeight} value={weight} />
      <Field keyboardType="decimal-pad" label="Waist in cm" maxLength={5} onChangeText={setWaist} value={waist} />
      <Field label="Note" maxLength={300} onChangeText={setNote} value={note} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bars: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  column: { alignItems: 'center', flex: 1, gap: 4 },
  bar: { backgroundColor: v.teal, borderRadius: 8, maxWidth: 44, width: '100%' },
  value: { color: v.text, fontSize: 12, fontWeight: '700' },
  name: { color: v.sub, fontSize: 11 },
})
