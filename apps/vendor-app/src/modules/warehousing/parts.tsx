import { useCallback, useEffect, useState } from 'react'
import { BackHandler, NativeModules, StyleSheet, Text as NativeText, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { stateNames } from '@shared/contracts/warehousing'
import type { WarehouseDto } from '@shared/contracts/warehousing'
import { QrCode } from 'lucide-react-native'
import { colors } from '../../theme'
import { Button, Fill, Input, Row, Sheet, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'

export type WarehouseProps = { warehouse: WarehouseDto }
export const pathOf = ({ id }: WarehouseDto) => `/warehousing/partner/warehouses/${id}`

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
const tones: Partial<Record<State, 'success' | 'warning' | 'danger' | 'info'>> = {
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

/** The bin to walk to, readable from an arm's length. */
export const BigCode = ({ children }: { children: string }) => <View><NativeText style={styles.big}>{children}</NativeText></View>
const styles = StyleSheet.create({ big: { color: colors.text, fontSize: 32, fontWeight: '800' } })
