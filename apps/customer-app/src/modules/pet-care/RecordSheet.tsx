import { useState } from 'react'
import { View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { healthRecordInputSchema, healthRecordSchema, vaccineNames, vaccines } from '@shared/contracts/pet-care'
import type { HealthRecordDto, Vaccine } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import { messageOf } from '../../kit/useLoad'
import { inForm, maskDate, problemsOf, recordNames, toDay } from './model'
import type { RecordKind } from './model'
import { Btn, Field, Pick, Sheet, TextLink, Words, k, text } from './parts'

const vaccineOptions = [...vaccines.map((id) => [id, vaccineNames[id]] as const), ['', 'Another one'] as const]
const NO_DAY = 'Write the date as day/month/year, such as 24/12/2026.'

/** Adds a vaccination, allergy or medicine, or changes one the owner wrote. */
export function RecordSheet({ kind, record, path, onClose, onDone }: {
  kind: RecordKind
  record: HealthRecordDto | undefined
  path: string
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [values, setValues] = useState({
    batch: record?.batch ?? '',
    happenedOn: inForm(record?.happenedOn ?? null),
    note: record?.note ?? '',
    title: record?.title ?? '',
    validUntil: inForm(record?.validUntil ?? null),
  })
  /** Undefined until it is chosen. Boarding checks these, so the name alone is not enough. */
  const [vaccine, setVaccine] = useState<Vaccine | '' | undefined>(record?.vaccine)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'save' | 'remove'>()
  const [asking, setAsking] = useState(false)
  const names = recordNames[kind]

  const run = async (what: 'save' | 'remove', action: () => Promise<unknown>) => {
    setBusy(what)
    setErrors({})
    try {
      await action()
      await onDone()
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      setBusy(undefined)
    }
  }
  const save = () => {
    const happenedOn = toDay(values.happenedOn)
    const validUntil = toDay(values.validUntil)
    const checked = healthRecordInputSchema.safeParse({ ...values, happenedOn: happenedOn ?? '', kind, validUntil: validUntil ?? '', vaccine: vaccine ?? '' })
    const wrong = {
      ...(checked.success ? {} : problemsOf(checked.error.issues)),
      ...(kind === 'vaccination' && vaccine === undefined ? { vaccine: 'Choose the vaccine.' } : {}),
      ...(happenedOn === undefined ? { happenedOn: NO_DAY } : {}),
      ...(validUntil === undefined ? { validUntil: NO_DAY } : {}),
    }
    if (!checked.success || Object.keys(wrong).length) return setErrors(wrong)
    void run('save', () => api(record ? `${path}/${record.id}` : path, healthRecordSchema, { body: checked.data, method: record ? 'PUT' : 'POST' }))
  }
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field
      label={label}
      value={values[name]}
      {...more}
      onChangeText={(next) => {
        setValues((now) => ({ ...now, [name]: name === 'happenedOn' || name === 'validUntil' ? maskDate(next) : next }))
        setErrors((now) => ({ ...now, [name]: '' }))
      }}
      {...(errors[name] ? { error: errors[name] } : {})}
    />
  )
  const date = (name: 'happenedOn' | 'validUntil', label: string) =>
    field(name, label, { keyboardType: 'number-pad', maxLength: 10, placeholder: 'DD/MM/YYYY' })

  if (record && asking) {
    return (
      <Sheet
        footer={
          <Btn busy={busy === 'remove'} label="Remove" onPress={() => void run('remove', () => api(`${path}/${record.id}`, z.null(), { method: 'DELETE' }))} tone="danger" />
        }
        onClose={() => setAsking(false)}
        title={`Remove ${record.title}?`}
      >
        <Words>It is deleted and cannot be brought back.</Words>
        {errors.all ? <Words style={text.error}>{errors.all}</Words> : null}
      </Sheet>
    )
  }
  return (
    <Sheet footer={<Btn busy={busy === 'save'} label="Save" onPress={save} />} onClose={onClose} title={record ? `Change this ${names.one}` : `Add ${kind === 'allergy' ? 'an' : 'a'} ${names.one}`}>
      {kind === 'vaccination' && (
        <Pick error={errors.vaccine} label="Vaccine" onPick={(next) => {
          setVaccine(next)
          setValues((now) => ({ ...now, title: next ? vaccineNames[next] : '' }))
          setErrors({})
        }} options={vaccineOptions} value={vaccine} />
      )}
      {(kind !== 'vaccination' || vaccine === '') && field('title', kind === 'vaccination' ? 'Name of the vaccine' : names.field, { maxLength: 120, placeholder: kind === 'vaccination' ? 'As it is written on the card' : names.hint })}
      {kind === 'vaccination' ? (
        <>
          {date('happenedOn', 'Given on')}
          {date('validUntil', 'Valid until')}
          {field('batch', 'Batch number (optional)', { autoCapitalize: 'characters', maxLength: 60 })}
        </>
      ) : (
        date('happenedOn', 'Since (optional)')
      )}
      {field('note', 'Note (optional)', { maxLength: 1000, multiline: true })}
      {errors.all ? <Words style={text.error}>{errors.all}</Words> : null}
      {record && (
        <View style={{ alignItems: 'center' }}>
          <TextLink label={`Remove this ${names.one}`} onPress={() => setAsking(true)} tint={k.danger} />
        </View>
      )}
    </Sheet>
  )
}
