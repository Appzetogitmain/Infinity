import { useCallback, useEffect, useState } from 'react'
import { BackHandler, NativeModules, StyleSheet, Text as NativeText, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { stateNames } from '@shared/contracts/warehousing'
import type { WarehouseDto } from '@shared/contracts/warehousing'
import { ImagePlus, QrCode } from 'lucide-react-native'
import type { z } from 'zod'
import { photoUrl } from '../../api'
import { choosePhoto, uploadPhoto } from '../../photo'
import { colors } from '../../theme'
import { Button, Failed, Fill, Input, Loading, Row, Sheet, Tag, Text, Thumb, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'

export type WarehouseProps = { warehouse: WarehouseDto }
export const pathOf = ({ id }: WarehouseDto) => `/warehousing/partner/warehouses/${id}`

export const sellerPath = '/warehousing/partner/seller'

/** The back button of the phone. The page that opened last gets it first. */
export function useBack(onBack: (() => void) | undefined) {
  useEffect(() => {
    if (!onBack) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
}

/** The reason of a wrong field says more than "correct the fields". */
export const reasonOf = (error: unknown) => (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs one change at a time and shows why it failed. Answers whether it worked. */
export function useAct() {
  const say = useSay()
  const [busy, run] = useBusy()
  const act = useCallback(async (action: () => Promise<unknown>, done = '') => {
    let worked = false
    await run(async () => {
      try {
        await action()
        worked = true
        if (done) say(done, 'success')
      } catch (error) {
        say(reasonOf(error))
      }
    })
    return worked
  }, [run, say])
  return { act, busy }
}

type State = keyof typeof stateNames
const tones: Partial<Record<State, 'neutral' | 'success' | 'warning' | 'danger' | 'info'>> = {
  active: 'success', declined: 'neutral', enquiry: 'warning', notice_given: 'warning', quoted: 'info', suspended: 'danger',
  allocated: 'info', arrived: 'info', cancelled: 'danger', checking: 'info', closed: 'success', delivered: 'success', difference_found: 'danger', dispatched: 'info', on_hold: 'danger', packed: 'info', picking: 'info', planned: 'warning', put_away: 'warning',
  received: 'warning', rejected: 'danger', returning: 'warning',
}
export const StatusTag = ({ value }: { value: State }) => <Tag label={stateNames[value]} tone={tones[value] ?? 'neutral'} />

/** The scanner of the phone's camera reads QR codes: those on our bins and parcels. Android: DeskPackage.kt. */
const desk = NativeModules.Desk as { scan: () => Promise<string> } | undefined

/** A code that is typed, comes from a Bluetooth scanner, or is read by the camera. A scanner presses Enter, which is `onDone`. */
export function CodeInput({ label, value, onChange, onDone, autoFocus = false }: { label: string; value: string; onChange: (code: string) => void; onDone?: (code: string) => void; autoFocus?: boolean }) {
  const say = useSay()
  const scan = async () => {
    try {
      const code = await desk?.scan()
      if (!code) return
      onChange(code)
      onDone?.(code)
    } catch {
      say('The camera could not open. Type the code instead.')
    }
  }
  return (
    <Row>
      <Fill><Input autoCapitalize="characters" autoCorrect={false} autoFocus={autoFocus} blurOnSubmit={false} label={label} onChangeText={onChange} onSubmitEditing={() => { if (value.trim()) onDone?.(value) }} value={value} /></Fill>
      {desk && <Button icon={QrCode} label="QR" onPress={() => void scan()} tone="soft" />}
    </Row>
  )
}

/** The fields of a form, checked with the rules that the server uses. */
export function useForm<T extends z.ZodType>(schema: T, start: Record<string, unknown>) {
  const [values, setValues] = useState(start)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const set = useCallback((change: Record<string, unknown>) => setValues((now) => ({ ...now, ...change })), [])
  /** The checked values, or undefined with a message at each wrong field. */
  const check = (): z.output<T> | undefined => {
    const checked = schema.safeParse(values)
    setProblems(checked.success ? {} : Object.fromEntries(checked.error.issues.map(({ path, message }) => [path.join('.'), message]).reverse()))
    return checked.success ? checked.data : undefined
  }
  return { check, problems, set, values }
}
export type Form = Omit<ReturnType<typeof useForm>, 'check'>
const numeric = ['phone', 'pincode']
/** One text field for each name. */
export const Fields = ({ form: { values, problems, set }, fields, tall }: { form: Form; fields: readonly (readonly [name: string, label: string])[]; tall?: string }) =>
  fields.map(([name, label]) => (
    <Input error={problems[name]} key={name} keyboardType={numeric.includes(name) ? 'number-pad' : name === 'email' ? 'email-address' : 'default'} label={label} multiline={name === tall} onChangeText={(text) => set({ [name]: text })} value={typeof values[name] === 'string' ? values[name] : ''} />
  ))

/** Asks for a few words before something is done. */
export function WordsSheet({ title, note, label = 'Reason', action, busy, onClose, onSend }: { title: string; note: string; label?: string; action: string; busy: boolean; onClose: () => void; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <Sheet onClose={onClose} title={title}>
      <Text tone="muted">{note}</Text>
      <Input label={label} maxLength={300} multiline onChangeText={setText} value={text} />
      <Button busy={busy} disabled={text.trim().length < 3} label={action} onPress={() => onSend(text.trim())} />
    </Sheet>
  )
}

/** What stands there until the answer of the server is here. */
export const Wait = ({ error, reload }: { error: string | undefined; reload: () => Promise<unknown> }) => (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)

/** Takes or chooses one photo and gives its path. */
export function PhotoField({ label, value, onChange }: { label: string; value: string; onChange: (path: string) => void }) {
  const { act, busy } = useAct()
  const add = () => void act(async () => {
    const photo = await choosePhoto()
    if (photo) onChange(await uploadPhoto('/warehousing/partner/photos', photo))
  })
  return <Row>{value ? <Thumb icon={ImagePlus} image={photoUrl(value)} size={52} /> : null}<Fill><Button busy={busy} icon={ImagePlus} label={value ? 'Change the photo' : label} onPress={add} tone="soft" /></Fill></Row>
}

/** The bin to walk to, readable from an arm's length. */
export const BigCode = ({ children }: { children: string }) => <View><NativeText style={styles.big}>{children}</NativeText></View>
const styles = StyleSheet.create({ big: { color: colors.text, fontSize: 32, fontWeight: '800' } })
