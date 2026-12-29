import { useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import type { z } from 'zod'
import { Button, Choices, Fill, Input, Page, Row, Strong, Text, Toggle } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { toPaise, toTime } from './model'

type Value = string | boolean | string[]
export type Values = Record<string, Value>
/** One line of a form. `money` is typed in rupees and `percent` in percent. `maybe` is money that can be left out. */
export type Field = {
  key: string
  label: string
  kind?: 'text' | 'long' | 'money' | 'maybe' | 'percent' | 'count' | 'kilos' | 'time' | 'phone' | 'code' | 'choice' | 'many' | 'toggle'
  options?: readonly (readonly [string, string])[]
  note?: string
  /** Hidden while it does not fit what is chosen above. */
  when?: (values: Values) => boolean
}

/** What is typed, as the server wants it. Undefined when it cannot be read. */
function read({ kind = 'text' }: Field, given: Value | undefined): unknown {
  const value = given ?? (['choice', 'many', 'toggle'].includes(kind) ? undefined : '')
  if (typeof value !== 'string') return value
  const clean = value.trim()
  if (kind === 'money' || kind === 'percent') return toPaise(clean || '0')
  if (kind === 'maybe') return clean === '' ? null : toPaise(clean)
  if (kind === 'count') return /^\d{0,6}$/.test(clean) ? Number(clean || '0') : undefined
  if (kind === 'kilos') return /^\d{0,5}(\.\d{1,3})?$/.test(clean) ? Math.round(Number(clean || '0') * 1000) : undefined
  if (kind === 'time') return toTime(clean)
  return kind === 'code' ? clean.toUpperCase() : clean
}
const wrongText: Partial<Record<NonNullable<Field['kind']>, string>> = { count: 'Enter a whole number.', kilos: 'Enter a weight such as 5 or 7.5.', time: 'Use a 24-hour time such as 09:00.' }

/** A page made from a list of lines. The contract checks it before anything is sent, and the server checks it again. */
export function Form<T extends z.ZodType>({ title, intro, fields, initial, schema, shape = (input) => input, submit = 'Save', onSend, onBack, children }: {
  title: string
  intro?: string
  fields: readonly Field[]
  initial: Values
  schema: T
  /** Turns the lines into the request when they are not the same. */
  shape?: (input: Record<string, unknown>) => unknown
  submit?: string
  onSend: (input: z.infer<T>) => Promise<unknown>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const set = (key: string, value: Value) => setValues((now) => ({ ...now, [key]: value }))
  const shown = fields.filter(({ when }) => !when || when(values))
  const send = () =>
    run(async () => {
      const given = Object.fromEntries(shown.map((field) => [field.key, read(field, values[field.key])]))
      const unread = Object.fromEntries(shown.filter((field) => given[field.key] === undefined).map(({ key, kind = 'text' }) => [key, wrongText[kind] ?? (kind === 'choice' ? 'Choose one.' : 'Enter an amount such as 79.')]))
      const checked = schema.safeParse(shape(given))
      if (!checked.success || Object.keys(unread).length) {
        const found = Object.fromEntries((checked.error?.issues ?? []).map(({ path, message }) => [String(path[0] ?? 'all'), message]))
        const hidden = Object.entries(found).find(([key]) => !shown.some((field) => field.key === key))
        return setErrors({ all: hidden?.[1] ?? 'Please correct the lines above.', ...found, ...unread })
      }
      try {
        setErrors({})
        await onSend(checked.data)
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  return (
    <Page {...(onBack ? { onBack } : {})} title={title}>
      {intro ? <Text tone="muted">{intro}</Text> : null}
      {shown.map(({ key, kind = 'text', label, note, options = [] }) => {
        const value = values[key]
        const problem = errors[key] ? <Text tone="danger">{errors[key]}</Text> : null
        if (kind === 'toggle') {
          return (
            <Row key={key}>
              <Fill><Strong>{label}</Strong>{note ? <Text size="caption" tone="muted">{note}</Text> : null}{problem}</Fill>
              <Toggle label={label} onChange={(isOn) => set(key, isOn)} value={value === true} />
            </Row>
          )
        }
        if (kind === 'choice' || kind === 'many') {
          const list = Array.isArray(value) ? value : []
          return (
            <View key={key} style={styles.field}>
              <Choices label={label} onPress={(id) => set(key, kind === 'choice' ? id : list.includes(id) ? list.filter((one) => one !== id) : [...list, id])} options={options} value={kind === 'choice' ? (typeof value === 'string' ? value : undefined) : list} />
              {note ? <Text size="caption" tone="muted">{note}</Text> : null}
              {problem}
            </View>
          )
        }
        const keyboard = ['money', 'maybe', 'percent', 'kilos'].includes(kind) ? 'decimal-pad' : kind === 'count' ? 'number-pad' : kind === 'phone' ? 'phone-pad' : 'default'
        const longest = { choice: 0, code: 20, count: 6, kilos: 8, long: 1000, many: 0, maybe: 9, money: 9, percent: 5, phone: 10, text: 120, time: 5, toggle: 0 }[kind]
        return (
          <View key={key} style={styles.field}>
            <Input autoCapitalize={kind === 'code' ? 'characters' : 'sentences'} error={errors[key]} keyboardType={keyboard} label={label} maxLength={longest} multiline={kind === 'long'} onChangeText={(text) => set(key, text)} value={typeof value === 'string' ? value : ''} />
            {note ? <Text size="caption" tone="muted">{note}</Text> : null}
          </View>
        )
      })}
      {children}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label={submit} onPress={() => void send()} />
    </Page>
  )
}

const styles = StyleSheet.create({ field: { gap: 4 } })
