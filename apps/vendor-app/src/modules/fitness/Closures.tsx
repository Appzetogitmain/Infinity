import { useCallback, useState } from 'react'
import { closureInputSchema, closureSchema } from '@shared/contracts/fitness/partner'
import type { ClosureDto, OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { ApiRequestError } from '@shared/contracts/http'
import { CalendarX2 } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { nextDays, showDay, toDay } from './model'

const listSchema = z.array(closureSchema)

/** Days the gym is closed, such as for repairs. Memberships last that much longer. */
export function ClosuresPage({ venue, onBack }: { venue: OwnedVenueDto; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}/closures`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, reload } = useLoad(load)
  const say = useSay()
  const [busy, run] = useBusy()
  const [isAdding, setIsAdding] = useState(false)
  const [opening, setOpening] = useState<ClosureDto>()
  const today = nextDays(1)[0]!
  const reopen = (closure: ClosureDto) =>
    run(async () => {
      try {
        await api(`${path}/${closure.id}/end`, listSchema, { method: 'POST' })
        say('Saved. Memberships end earlier again.', 'success')
      } catch (e) {
        say(messageOf(e))
      }
      setOpening(undefined)
      await reload()
    })
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        isAdding ? (
          <AddSheet onClose={() => setIsAdding(false)} onSaved={reload} path={path} />
        ) : opening ? (
          <Sheet onClose={() => setOpening(undefined)} title={opening.from > today ? 'Do not close?' : 'Open again today?'}>
            <Text tone="muted">Memberships lose the extra days you were not closed. Classes and day passes that were cancelled stay cancelled.</Text>
            <Button busy={busy} label={opening.from > today ? 'Take back' : 'Open again'} onPress={() => void reopen(opening)} />
          </Sheet>
        ) : undefined
      }
      title="Closed days"
    >
      <Text tone="muted">For repairs or a holiday. Every membership lasts longer by the days you are closed, and classes and day passes on these days are cancelled with all money back.</Text>
      <Button label="Close for some days" onPress={() => setIsAdding(true)} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={CalendarX2}>No closed days.</Empty>}
      {data?.map((closure) => (
        <Box key={closure.id}>
          <Row>
            <Fill>
              <Strong>{closure.from === closure.to ? showDay(closure.from) : `${showDay(closure.from)} to ${showDay(closure.to)}`}</Strong>
              <Text size="caption" tone="muted">{closure.reason}</Text>
            </Fill>
            {closure.to < today ? <Tag label="Over" /> : closure.from <= today ? <Tag label="Closed now" tone="danger" /> : <Tag label="Planned" tone="warning" />}
          </Row>
          {closure.to >= today && <Link label={closure.from > today ? 'Take back' : 'Open again'} onPress={() => setOpening(closure)} />}
        </Box>
      ))}
    </Page>
  )
}

function AddSheet({ path, onClose, onSaved }: { path: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const say = useSay()
  const save = () =>
    run(async () => {
      const checked = closureInputSchema.safeParse({ from: toDay(from) ?? '', reason, to: toDay(to || from) ?? '' })
      if (!checked.success) return setErrors(Object.fromEntries(checked.error.issues.map(({ path: at, message }) => [String(at[0]), message])))
      try {
        await api(path, listSchema, { body: checked.data, method: 'POST' })
        say('Saved. Customers with a booking get their money back.', 'success')
        await onSaved()
        onClose()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  const error = (field: string) => (errors[field] ? { error: errors[field] } : {})
  const day = (text: string) => (toDay(text) ? showDay(toDay(text)!) : 'day-month-year')
  return (
    <Sheet onClose={onClose} title="Close for some days">
      <Input keyboardType="numbers-and-punctuation" label={`First closed day (${day(from)})`} maxLength={10} onChangeText={setFrom} placeholder="25-12-2026" value={from} {...error('from')} />
      <Input keyboardType="numbers-and-punctuation" label={`Last closed day (${day(to)}). Empty is one day.`} maxLength={10} onChangeText={setTo} placeholder="28-12-2026" value={to} {...error('to')} />
      <Input label="Reason, customers read it" maxLength={300} multiline onChangeText={setReason} placeholder="We are laying a new floor." value={reason} {...error('reason')} />
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Text size="caption" tone="muted">Classes and day passes on these days are cancelled at once and paid back. This cannot be undone.</Text>
      <Button busy={busy} label="Close and tell customers" onPress={() => void save()} tone="danger" />
    </Sheet>
  )
}
