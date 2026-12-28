import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Linking } from 'react-native'
import {
  hsCreditsSchema, hsLeavesSchema, hsNoticesSchema, hsTrainingSchema, hsWorkerInputSchema, hsWorkersSchema,
} from '@shared/contracts/home-services'
import type { HsPack, HsTraining } from '@shared/contracts/home-services'
import { Bell, CalendarOff, UsersRound } from 'lucide-react-native'
import type { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Segment, Sheet, Strong, Tag, Text, Toggle } from '../../ui'
import { useLoad } from '../../useLoad'
import { leaveOf, rupees, showWhen } from './model'
import { path, useAct, useBack } from './parts'

type Props = { onBack: () => void; onChanged: () => void }
const showDay = (time: string) => new Date(time).toDateString().slice(4)

/** One thing of the server on a page of its own. */
function useOne<T extends z.ZodType>(at: string, schema: T, onBack: () => void) {
  const load = useCallback(() => api(`${path}${at}`, schema), [at, schema])
  useBack(onBack)
  return useLoad(load)
}
const Wait = ({ title, error, onBack, reload }: { title: string; error: string | undefined; onBack: () => void; reload: () => Promise<void> }) => (
  <Page onBack={onBack} title={title}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
)

/* ---------- Credits and subscription ---------- */

export function CreditsPage({ onBack, onChanged, perJob }: Props & { perJob: number }) {
  const { data, error, reload, change } = useOne('/credits', hsCreditsSchema, onBack)
  const [pack, setPack] = useState<HsPack>()
  const close = useCallback(() => setPack(undefined), [])
  const { act, busy } = useAct()
  if (!data) return <Wait error={error} onBack={onBack} reload={reload} title="Credits" />
  const buy = ({ id }: HsPack) =>
    void act(async () => {
      const next = await api(`${path}/packs/${id}/buy`, hsCreditsSchema, { method: 'POST' })
      change(() => next)
      close()
      onChanged()
    }, 'Bought.')
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        pack && (
          <Sheet onClose={close} title={pack.name}>
            <Text>{pack.description || (pack.credits ? `${pack.credits} credits` : `${pack.days} days without credits`)}</Text>
            <Text tone="muted">{`${rupees(pack.pricePaise)} is taken from your balance of ${rupees(data.balancePaise)}.`}</Text>
            <Button busy={busy} disabled={data.balancePaise < pack.pricePaise} label={data.balancePaise < pack.pricePaise ? 'Your balance is too low' : `Buy for ${rupees(pack.pricePaise)}`} onPress={() => buy(pack)} />
          </Sheet>
        )
      }
      title="Credits"
    >
      <Box>
        <Text size="title">{`${data.credits} credits`}</Text>
        <Text tone="muted">{perJob ? `Each job you accept takes ${perJob}. They come back when the customer cancels.` : 'Jobs take no credits at the moment.'}</Text>
        {data.subscriptionEndsAt && <Text>{`Your subscription runs until ${showDay(data.subscriptionEndsAt)}. Jobs take no credits until then.`}</Text>}
      </Box>
      {data.packs.length > 0 && (
        <Card title="Buy">
          {data.packs.map((one) => (
            <Row key={one.id}>
              <Fill>
                <Strong>{one.name}</Strong>
                <Text tone="muted">{one.credits ? `${one.credits} credits` : `Subscription for ${one.days} days`}</Text>
              </Fill>
              <Link label={rupees(one.pricePaise)} onPress={() => setPack(one)} />
            </Row>
          ))}
        </Card>
      )}
      {data.entries.length > 0 && (
        <Card title="History">
          {data.entries.map((entry) => (
            <Row key={entry.id}>
              <Fill>
                <Text>{entry.title}</Text>
                <Text tone="muted">{showDay(entry.createdAt)}</Text>
              </Fill>
              <Strong>{`${entry.amount > 0 ? '+' : ''}${entry.amount}`}</Strong>
            </Row>
          ))}
        </Card>
      )}
    </Page>
  )
}

/* ---------- Training ---------- */

export function TrainingPage({ onBack, onChanged }: Props) {
  const { data, error, reload, change } = useOne('/training', hsTrainingSchema, onBack)
  const [answers, setAnswers] = useState<Record<string, number>>()
  const { act, busy } = useAct()
  if (!data) return <Wait error={error} onBack={onBack} reload={reload} title="Training" />
  const send = () =>
    void act(async () => {
      const next = await api(`${path}/training`, hsTrainingSchema, { body: { answers: Object.entries(answers ?? {}).map(([id, option]) => ({ id, option })) }, method: 'POST' })
      change(() => next)
      setAnswers(undefined)
      onChanged()
    })
  if (answers) {
    return (
      <Page bar={<Button busy={busy} disabled={data.questions.some(({ id }) => !(id in answers))} label="Send my answers" onPress={send} />} onBack={() => setAnswers(undefined)} title="Test">
        {data.questions.map((q, n) => (
          <Box key={q.id}>
            <Choices
              label={`${n + 1}. ${q.text}`}
              onPress={(option) => setAnswers({ ...answers, [q.id]: Number(option) })}
              options={q.options.map((option, i) => [String(i), option] as const)}
              value={q.id in answers ? String(answers[q.id]) : undefined}
            />
          </Box>
        ))}
      </Page>
    )
  }
  return (
    <Page onBack={onBack} onRefresh={reload} title="Training">
      <Result training={data} />
      {data.videos.length > 0 && (
        <Card title="Watch first">
          {data.videos.map((v) => (
            <Row key={v.id}>
              <Fill>
                <Strong>{v.title}</Strong>
                {v.description ? <Text tone="muted">{v.description}</Text> : null}
              </Fill>
              <Link label="Watch" onPress={() => void Linking.openURL(v.url)} />
            </Row>
          ))}
        </Card>
      )}
      {data.questions.length > 0 && !data.isPassed && <Button disabled={data.nextTryAt !== null} label="Start the test" onPress={() => setAnswers({})} />}
      {!data.questions.length && <Text tone="muted">There is no test yet.</Text>}
    </Page>
  )
}
function Result({ training: { score, isPassed, passPercent, nextTryAt } }: { training: HsTraining }) {
  if (score === null) return <Text tone="muted">{`Watch the videos, then take the test. You need ${passPercent}% right answers.`}</Text>
  return (
    <Box alert={!isPassed}>
      <Strong>{`${isPassed ? 'Passed' : 'Not passed'}: ${score}%`}</Strong>
      {!isPassed && <Text tone="muted">{nextTryAt ? `You need ${passPercent}%. Try again after ${new Date(nextTryAt).toString().slice(4, 21)}.` : `You need ${passPercent}%. You can try again now.`}</Text>}
    </Box>
  )
}

/* ---------- Time away ---------- */

const answersOf = { approved: ['Approved', 'success'], asked: ['Waiting', 'warning'], refused: ['Refused', 'danger'] } as const

export function LeavePage({ onBack }: { onBack: () => void }) {
  const { data, error, reload, change } = useOne('/leaves', hsLeavesSchema, onBack)
  const [isAsking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])
  const { act, busy } = useAct()
  if (!data) return <Wait error={error} onBack={onBack} reload={reload} title="Time away" />
  const ask = (body: object) =>
    void act(async () => {
      const next = await api(`${path}/leaves`, hsLeavesSchema, { body, method: 'POST' })
      change(() => next)
      close()
    }, 'Asked. We will answer soon.')
  return (
    <Page bar={<Button disabled={data.some((l) => l.status === 'asked')} label="Ask for time away" onPress={() => setAsking(true)} />} onBack={onBack} onRefresh={reload} overlay={isAsking ? <LeaveSheet busy={busy} onClose={close} onSend={ask} /> : undefined} title="Time away">
      <Text tone="muted">While an approved time runs, you get no new jobs. Jobs you have accepted stay yours.</Text>
      {!data.length && <Empty icon={CalendarOff}>You have not asked for time away yet.</Empty>}
      {data.map((l) => {
        const [label, tone] = answersOf[l.status as keyof typeof answersOf] ?? answersOf.asked
        return (
          <Box key={l.id}>
            <Row>
              <Fill><Strong>{`${new Date(l.startsAt).toString().slice(4, 21)} to ${new Date(l.endsAt).toString().slice(4, 21)}`}</Strong></Fill>
              <Tag label={label} tone={tone} />
            </Row>
            {l.reason ? <Text>{l.reason}</Text> : null}
            {l.note ? <Text tone="muted">{`Answer: ${l.note}`}</Text> : null}
          </Box>
        )
      })}
    </Page>
  )
}

function LeaveSheet({ busy, onClose, onSend }: { busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [kind, setKind] = useState<'hours' | 'days'>('days')
  const [start, setStart] = useState('0')
  const [length, setLength] = useState('1')
  const [reason, setReason] = useState('')
  const [now] = useState(() => Date.now())
  const days = Array.from({ length: 14 }, (_, i) => [String(i), i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(now + i * 86_400_000).toDateString().slice(0, 10)] as const)
  const count = Number(length)
  const isGood = Number.isInteger(count) && count >= 1 && count <= (kind === 'hours' ? 23 : 60) && reason.trim().length >= 3
  return (
    <Sheet onClose={onClose} title="Ask for time away">
      <Segment onChange={setKind} options={[['days', 'Whole days'], ['hours', 'Some hours from now']]} value={kind} />
      {kind === 'days' && <Choices label="From" onPress={setStart} options={days} value={start} />}
      <Input keyboardType="number-pad" label={kind === 'days' ? 'How many days' : 'How many hours'} maxLength={2} onChangeText={setLength} value={length} />
      <Input label="Why?" maxLength={300} onChangeText={setReason} value={reason} />
      <Button busy={busy} disabled={!isGood} label="Send" onPress={() => onSend({ ...leaveOf(kind, Number(start), count, Date.now()), reason: reason.trim() })} />
    </Sheet>
  )
}

/* ---------- Helpers ---------- */

type Worker = z.infer<typeof hsWorkersSchema>[number]

export function WorkersPage({ onBack }: { onBack: () => void }) {
  const { data, error, reload, change } = useOne('/workers', hsWorkersSchema, onBack)
  const [open, setOpen] = useState<{ worker?: Worker }>()
  const close = useCallback(() => setOpen(undefined), [])
  const { act, busy } = useAct()
  if (!data) return <Wait error={error} onBack={onBack} reload={reload} title="My helpers" />
  const save = (body: object, id?: string) =>
    void act(async () => {
      const next = await api(`${path}/workers${id ? `/${id}` : ''}`, hsWorkersSchema, { body, method: id ? 'PUT' : 'POST' })
      change(() => next)
      close()
    }, 'Saved.')
  return (
    <Page bar={<Button label="Add a helper" onPress={() => setOpen({})} />} onBack={onBack} onRefresh={reload} overlay={open && <WorkerSheet busy={busy} onClose={close} onSave={(body) => save(body, open.worker?.id)} worker={open.worker} />} title="My helpers">
      <Text tone="muted">People who work for you. Choose one on a job, and the customer sees who comes.</Text>
      {!data.length && <Empty icon={UsersRound}>No helpers yet.</Empty>}
      {data.map((w) => (
        <Box key={w.id} onPress={() => setOpen({ worker: w })}>
          <Row>
            <Fill>
              <Strong>{w.name}</Strong>
              <Text tone="muted">{`+91 ${w.phone}`}</Text>
            </Fill>
            <Tag label={w.isActive ? `${w.jobs} open ${w.jobs === 1 ? 'job' : 'jobs'}` : 'Off'} tone={w.isActive ? 'success' : 'neutral'} />
          </Row>
        </Box>
      ))}
    </Page>
  )
}

function WorkerSheet({ worker, busy, onClose, onSave }: { worker: Worker | undefined; busy: boolean; onClose: () => void; onSave: (body: object) => void }) {
  const [name, setName] = useState(worker?.name ?? '')
  const [phone, setPhone] = useState(worker?.phone ?? '')
  const [isActive, setActive] = useState(worker?.isActive ?? true)
  const input = hsWorkerInputSchema.safeParse({ isActive, name, phone })
  return (
    <Sheet onClose={onClose} title={worker ? 'Change the helper' : 'New helper'}>
      <Input label="Name" maxLength={80} onChangeText={setName} value={name} />
      <Input keyboardType="number-pad" label="Phone number" maxLength={10} onChangeText={(text) => setPhone(text.replace(/\D/g, ''))} value={phone} />
      <Row>
        <Fill><Text>Works for me now</Text></Fill>
        <Toggle label="Works for me now" onChange={setActive} value={isActive} />
      </Row>
      <Button busy={busy} disabled={!input.success} label="Save" onPress={() => input.success && onSave(input.data)} />
    </Sheet>
  )
}

/** Chooses who goes to a job. */
export function SendSheet({ now, busy, onClose, onSend }: { now: string | null; busy: boolean; onClose: () => void; onSend: (workerId: string | null) => void }) {
  const load = useCallback(() => api(`${path}/workers`, hsWorkersSchema), [])
  const { data, error, reload } = useLoad(load)
  const active = data?.filter((w) => w.isActive) ?? []
  const choice = (id: string | null, label: string): ReactNode => <Button busy={busy} disabled={id === now} key={label} label={label} onPress={() => onSend(id)} tone="soft" />
  return (
    <Sheet onClose={onClose} title="Who goes to this job?">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && choice(null, 'I go myself')}
      {active.map((w) => choice(w.id, w.name))}
      {data && !active.length && <Text tone="muted">Add helpers under More, My helpers.</Text>}
    </Sheet>
  )
}

/* ---------- Messages ---------- */

export function NoticesPage({ onBack }: { onBack: () => void }) {
  const { data, error, reload } = useOne('/notices', hsNoticesSchema, onBack)
  const [now] = useState(() => Date.now())
  if (!data) return <Wait error={error} onBack={onBack} reload={reload} title="Messages" />
  return (
    <Page onBack={onBack} onRefresh={reload} title="Messages">
      {!data.length && <Empty icon={Bell}>Messages from Infinity show here.</Empty>}
      {data.map((n) => (
        <Box key={n.id}>
          <Strong>{n.title}</Strong>
          <Text>{n.body}</Text>
          <Text tone="muted">{showWhen(n.createdAt, now)}</Text>
        </Box>
      ))}
    </Page>
  )
}
