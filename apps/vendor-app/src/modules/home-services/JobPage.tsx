import { useCallback, useState } from 'react'
import { Linking } from 'react-native'
import { homeServiceStateNames, hsJobSchema } from '@shared/contracts/home-services'
import type { HsJob } from '@shared/contracts/home-services'
import { MapPin, Phone } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Failed, Fill, Input, Link, Loading, Page, Row, Sheet, Stars, Strong, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { isOpen, nextStep, rupees, showWhen, toExtras } from './model'
import type { Typed } from './model'
import { path, useAct, useBack } from './parts'
import { SosSheet } from './Sos'
import { SendSheet } from './Team'

const emptyRow: Typed = { name: '', price: '', quantity: '1' }

/** One job, with the next thing to do at the bottom. */
export function JobPage({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const load = useCallback(() => api(`${path}/jobs/${id}`, hsJobSchema), [id])
  // The customer may cancel or answer to added work while this is open.
  const { data: job, error, reload, change } = useLoad(load, 8_000)
  const { act, busy } = useAct()
  const [open, setOpen] = useState<'code' | 'extras' | 'release' | 'send' | 'sos'>()
  const close = useCallback(() => setOpen(undefined), [])
  const now = useNow()
  useBack(onBack)

  if (!job) {
    return (
      <Page onBack={onBack} title="Job">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </Page>
    )
  }

  const send = async (to: string, body: object, done?: string) => {
    const worked = await act(async () => {
      const next = await api(`${path}/jobs/${id}${to}`, hsJobSchema, { body, method: 'POST' })
      change(() => next)
      close()
      onChanged()
    }, done)
    if (!worked) void reload()
  }
  const release = (reason: string) =>
    void act(async () => {
      await api(`${path}/jobs/${id}/release`, z.null(), { body: { reason }, method: 'POST' })
      onChanged()
      onBack()
    }, 'The job was given back.')
  const step = nextStep(job)
  const isRunning = isOpen(job.status)
  const canRelease = job.status === 'assigned' || job.status === 'on_the_way'
  const place = job.location

  return (
    <Page
      bar={step && <Button busy={busy} label={step.label} onPress={() => (step.code ? setOpen('code') : void send('/step', { to: step.to }))} />}
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'code' && step?.code ? (
          <CodeSheet busy={busy} collectPaise={step.to === 'completed' ? job.collectPaise : 0} label={step.label} note={step.code} onClose={close} onSend={(code) => void send('/step', { code, to: step.to })} />
        ) : open === 'extras' ? (
          <ExtrasSheet busy={busy} first={job} onClose={close} onSend={(extras) => void send('/extras', { extras }, 'Sent to the customer.')} />
        ) : open === 'release' ? (
          <ReleaseSheet busy={busy} onClose={close} onSend={release} />
        ) : open === 'send' ? (
          <SendSheet busy={busy} now={job.worker?.id ?? null} onClose={close} onSend={(workerId) => void send('/worker', { workerId }, 'Saved.')} />
        ) : open === 'sos' ? (
          <SosSheet bookingId={id} onClose={close} />
        ) : undefined
      }
      title={`Job #${id.slice(-6).toUpperCase()}`}
    >
      <Box>
        <Strong>{homeServiceStateNames[job.status]}</Strong>
        <Text>{`${job.isInstant ? 'As soon as possible, by ' : ''}${showWhen(job.scheduledAt, now)}`}</Text>
      </Box>
      <Card title="Customer">
        <Strong>{job.customerName}</Strong>
        <Text>{job.address || job.area}</Text>
        {job.note ? <Text tone="muted">{`Note: ${job.note}`}</Text> : null}
        <Row>
          {job.phone ? <Fill><Button icon={Phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${job.phone.slice(-10)}`)} tone="soft" /></Fill> : null}
          {place && <Fill><Button icon={MapPin} label="Directions" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`)} tone="soft" /></Fill>}
        </Row>
      </Card>
      <Card title="Work">
        {job.items.map((item, i) => (
          <Row key={i}>
            <Fill><Text>{`${[item.name, item.options.join(', ')].filter(Boolean).join(': ')} × ${item.quantity}`}</Text></Fill>
            <Text>{rupees(item.pricePaise * item.quantity)}</Text>
          </Row>
        ))}
        {job.extras.map((extra, i) => (
          <Row key={`extra-${i}`}>
            <Fill><Text>{`Added: ${extra.name} × ${extra.quantity}`}</Text></Fill>
            <Text>{rupees(extra.pricePaise * extra.quantity)}</Text>
          </Row>
        ))}
        {job.extrasStatus !== 'none' && (
          <Text tone={job.extrasStatus === 'refused' ? 'danger' : 'muted'}>
            {{ accepted: 'The customer accepted the added work.', asked: 'Waiting for the customer to accept the added work in their app.', refused: 'The customer refused the added work. Do only what was booked.' }[job.extrasStatus]}
          </Text>
        )}
        {job.status === 'in_progress' && job.extrasStatus !== 'accepted' && <Link label={job.extras.length ? 'Change the added work' : 'Add parts or more work'} onPress={() => setOpen('extras')} />}
      </Card>
      <Card title="Money">
        {job.status !== 'completed' && (
          <Row>
            <Fill><Text>Take from the customer in cash</Text></Fill>
            <Strong>{rupees(job.collectPaise)}</Strong>
          </Row>
        )}
        <Row>
          <Fill><Text>You get</Text></Fill>
          <Strong>{rupees(job.earnPaise)}</Strong>
        </Row>
      </Card>
      {job.rating !== null && (
        <Card title="Rating">
          <Stars value={job.rating} />
          {job.review ? <Text>{job.review}</Text> : null}
        </Card>
      )}
      {isRunning && (
        <Card title="Who goes">
          <Row>
            <Fill><Text>{job.worker ? `${job.worker.name}, +91 ${job.worker.phone}` : 'You go yourself.'}</Text></Fill>
            <Link label="Change" onPress={() => setOpen('send')} />
          </Row>
        </Card>
      )}
      {isRunning && <Link danger label="Emergency" onPress={() => setOpen('sos')} />}
      {canRelease && <Link danger label="I cannot do this job" onPress={() => setOpen('release')} />}
    </Page>
  )
}

function CodeSheet({ label, note, collectPaise, busy, onClose, onSend }: { label: string; note: string; collectPaise: number; busy: boolean; onClose: () => void; onSend: (code: string) => void }) {
  const [code, setCode] = useState('')
  return (
    <Sheet onClose={onClose} title={label}>
      {collectPaise > 0 && <Strong>{`Take ${rupees(collectPaise)} in cash`}</Strong>}
      <Text tone="muted">{note}</Text>
      <Input autoFocus keyboardType="number-pad" label="Code of the customer" maxLength={4} onChangeText={(text) => setCode(text.replace(/\D/g, ''))} value={code} />
      <Button busy={busy} disabled={code.length < 4} label={label} onPress={() => onSend(code)} />
    </Sheet>
  )
}

function ExtrasSheet({ first, busy, onClose, onSend }: { first: HsJob; busy: boolean; onClose: () => void; onSend: (extras: HsJob['extras']) => void }) {
  const [rows, setRows] = useState<Typed[]>(() =>
    first.extras.length ? first.extras.map((e) => ({ name: e.name, price: String(e.pricePaise / 100), quantity: String(e.quantity) })) : [emptyRow]
  )
  const change = (at: number, patch: Partial<Typed>) => setRows(rows.map((row, i) => (i === at ? { ...row, ...patch } : row)))
  const extras = toExtras(rows)
  return (
    <Sheet onClose={onClose} title="Parts or more work">
      <Text tone="muted">The customer sees this in their app and must accept it before you do it.</Text>
      {rows.map((row, i) => (
        <Box key={i}>
          <Input label="What" maxLength={80} onChangeText={(name) => change(i, { name })} value={row.name} />
          <Row>
            <Fill><Input keyboardType="decimal-pad" label="Price of one (₹)" onChangeText={(price) => change(i, { price })} value={row.price} /></Fill>
            <Fill><Input keyboardType="number-pad" label="How many" maxLength={2} onChangeText={(quantity) => change(i, { quantity })} value={row.quantity} /></Fill>
          </Row>
          {rows.length > 1 && <Link danger label="Remove" onPress={() => setRows(rows.filter((_, at) => at !== i))} />}
        </Box>
      ))}
      {rows.length < 20 && <Link label="Add another" onPress={() => setRows([...rows, emptyRow])} />}
      <Button busy={busy} disabled={!extras} label={extras ? `Ask for ${rupees(extras.reduce((sum, e) => sum + e.pricePaise * e.quantity, 0))}` : 'Send to the customer'} onPress={() => extras && onSend(extras)} />
    </Sheet>
  )
}

function ReleaseSheet({ busy, onClose, onSend }: { busy: boolean; onClose: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Sheet onClose={onClose} title="Give this job back?">
      <Text tone="muted">It is offered to other professionals. You cannot take it again.</Text>
      <Input label="Why?" maxLength={200} onChangeText={setReason} value={reason} />
      <Button busy={busy} disabled={reason.trim().length < 3} label="Give it back" onPress={() => onSend(reason.trim())} tone="danger" />
    </Sheet>
  )
}
