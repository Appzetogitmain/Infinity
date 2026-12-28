import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import type { z } from 'zod'
import { Button, Choices, Fill, Input, Page, Row, Strong, Text, Toggle } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { inForm, toCount, toDay, toPaise, toTime } from './model'

type Options = readonly (readonly [string, string])[]
type Value = string | boolean | string[]
type Values = Record<string, Value>
/** One line of a form. `money` is typed in rupees, `percent` in percent, and `day` as 25-12-2026. */
export type Field = {
  key: string
  label: string
  kind?: 'text' | 'long' | 'money' | 'percent' | 'count' | 'time' | 'day' | 'phone' | 'choice' | 'many' | 'toggle'
  options?: Options
  note?: string
  /** Hidden while it does not fit what is chosen above. */
  when?: (values: Values) => boolean
}

/** What is typed, as the server wants it. Something that cannot be read becomes undefined, so the check refuses it. */
function read({ kind = 'text' }: Field, given: Value | undefined): unknown {
  // A line nobody touched is empty, not missing.
  const value = given ?? (['choice', 'many', 'toggle'].includes(kind) ? undefined : '')
  if (typeof value !== 'string') return value
  if (kind === 'money') return toPaise(value.trim() || '0')
  if (kind === 'percent') return toPaise(value.trim() || '0')
  if (kind === 'count') return toCount(value.trim() || '0')
  if (kind === 'time') return toTime(value)
  if (kind === 'day') return toDay(value)
  return value.trim()
}
/** What is saved, as it is typed. */
export const typed = {
  money: inForm,
  day: (day: string) => day.split('-').reverse().join('-'),
}

export function Form<T extends z.ZodType>({ title, intro, fields, initial, schema, shape = (input) => input, submit = 'Save', onSend, onBack, children }: {
  title: string
  intro?: string
  fields: Field[]
  initial: Values
  schema: T
  /** Turns the fields into the request when they are not the same. */
  shape?: (input: Record<string, unknown>) => unknown
  submit?: string
  onSend: (input: z.infer<T>) => Promise<unknown>
  onBack: () => void
  children?: (values: Values) => ReactNode
}) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const set = (key: string, value: Value) => setValues((now) => ({ ...now, [key]: value }))
  const shown = fields.filter(({ when }) => !when || when(values))
  const send = () =>
    run(async () => {
      const checked = schema.safeParse(shape(Object.fromEntries(shown.map((field) => [field.key, read(field, values[field.key])]))))
      if (!checked.success) {
        const found = Object.fromEntries(checked.error.issues.map(({ path, message }) => [String(path[0] ?? 'all'), message]))
        for (const field of shown) {
          if (read(field, values[field.key]) === undefined) found[field.key] = field.kind === 'time' ? 'Use a 24-hour time such as 06:30.' : field.kind === 'day' ? 'Use a day such as 25-12-2026.' : 'Enter a number.'
        }
        return setErrors({ all: 'Please correct the fields above.', ...found })
      }
      try {
        await onSend(checked.data)
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  return (
    <Page onBack={onBack} title={title}>
      {intro ? <Text tone="muted">{intro}</Text> : null}
      {shown.map(({ key, kind = 'text', label, note, options = [] }) => {
        const value = values[key]
        const problem = errors[key] ? <Text tone="danger">{errors[key]}</Text> : null
        if (kind === 'toggle') {
          return (
            <Row key={key}>
              <Fill>
                <Strong>{label}</Strong>
                {note ? <Text size="caption" tone="muted">{note}</Text> : null}
                {problem}
              </Fill>
              <Toggle label={label} onChange={(on) => set(key, on)} value={value === true} />
            </Row>
          )
        }
        if (kind === 'choice' || kind === 'many') {
          const list = Array.isArray(value) ? value : []
          return (
            <Fill key={key}>
              <Choices label={label} onPress={(id) => set(key, kind === 'choice' ? id : list.includes(id) ? list.filter((one) => one !== id) : [...list, id])} options={options} value={kind === 'choice' ? String(value ?? '') : list} />
              {problem}
            </Fill>
          )
        }
        const keyboard = kind === 'money' || kind === 'percent' ? 'decimal-pad' : kind === 'count' ? 'number-pad' : kind === 'phone' ? 'phone-pad' : 'default'
        const longest = { text: 80, long: 400, money: 9, percent: 5, count: 4, time: 5, day: 10, phone: 10 }[kind]
        return <Input error={errors[key]} key={key} keyboardType={keyboard} label={label} maxLength={longest} multiline={kind === 'long'} onChangeText={(text) => set(key, text)} placeholder={note} value={String(value ?? '')} />
      })}
      {children?.(values)}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label={submit} onPress={() => void send()} />
    </Page>
  )
}
