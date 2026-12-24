import { useCallback, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, TextInput, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { openTicketSchema, replySchema, supportTicketDetailSchema, supportTicketSchema } from '@shared/contracts/support'
import type { SupportMessageDto, SupportStatus, SupportTicketDto } from '@shared/contracts/support'
import { LifeBuoy, Plus, Send } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Loading, Page, Row, Strong, Tag, Text } from '../../../ui'
import { messageOf, useBusy, useLoad } from '../../../useLoad'
import { useBack, when } from './shared'
import type { MoreProps } from './shared'

const MODULE = 'food'
/** How often an open list or conversation asks for news. */
const REFRESH_MS = 10_000
const listSchema = z.array(supportTicketSchema)
const topics = [['Payout', 'Payout'], ['Orders', 'Orders'], ['Menu', 'Menu'], ['Documents', 'Documents'], ['Account', 'Account'], ['Other', 'Other']] as const
type Topic = (typeof topics)[number][0]
const statuses: Record<SupportStatus, readonly [string, 'info' | 'warning' | 'success' | 'neutral']> = {
  closed: ['Closed', 'neutral'],
  in_progress: ['Being looked at', 'warning'],
  open: ['Open', 'info'],
  resolved: ['Answered', 'success'],
}
const StatusTag = ({ status }: { status: SupportStatus }) => <Tag label={statuses[status][0]} tone={statuses[status][1]} />

type Open = { name: 'new' } | { name: 'ticket'; id: string }

/** The partner's requests for help with Food: the list, a new request, and the conversation of one. */
export function Support({ onBack }: MoreProps) {
  const [open, setOpen] = useState<Open>()
  const close = useCallback(() => setOpen(undefined), [])
  useBack(open ? close : onBack)

  if (open?.name === 'new') return <NewRequest onBack={close} onSent={(id) => setOpen({ id, name: 'ticket' })} />
  if (open?.name === 'ticket') return <Conversation id={open.id} onBack={close} />
  return <Requests onBack={onBack} onNew={() => setOpen({ name: 'new' })} onOpen={(id) => setOpen({ id, name: 'ticket' })} />
}

const fetchList = () => api(`/support/tickets?module=${MODULE}`, listSchema)

function Requests({ onBack, onNew, onOpen }: { onBack: () => void; onNew: () => void; onOpen: (id: string) => void }) {
  const { data, error, reload } = useLoad(fetchList, REFRESH_MS, 'food-support')
  return (
    <Page onBack={onBack} onRefresh={reload} title="Help & support">
      <Box>
        <Strong>Need help?</Strong>
        <Text tone="muted">Tell us about a problem with orders, payouts, your menu or your account. The replies show here.</Text>
        <Button icon={Plus} label="New request" onPress={onNew} />
      </Box>
      <Heading>Your requests</Heading>
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          {data.length === 0 ? (
            <Empty icon={LifeBuoy}>No requests yet.</Empty>
          ) : (
            data.map((ticket) => <RequestCard key={ticket.id} onOpen={onOpen} ticket={ticket} />)
          )}
        </>
      )}
    </Page>
  )
}

const RequestCard = ({ ticket, onOpen }: { ticket: SupportTicketDto; onOpen: (id: string) => void }) => (
  <Box onPress={() => onOpen(ticket.id)}>
    <Row>
      <Fill>
        <Strong>{ticket.subject}</Strong>
        <Text size="caption" tone="muted">{[ticket.number, ticket.topic].filter(Boolean).join(' · ')}</Text>
      </Fill>
      <StatusTag status={ticket.status} />
    </Row>
    <Text size="caption" tone="muted">Last message {when(ticket.lastMessageAt)}</Text>
  </Box>
)

type Errors = { subject?: string | undefined; message?: string | undefined; form?: string | undefined }

function NewRequest({ onBack, onSent }: { onBack: () => void; onSent: (id: string) => void }) {
  const [topic, setTopic] = useState<Topic>('Orders')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, run] = useBusy()

  const send = () => {
    const checked = openTicketSchema.safeParse({ kind: 'ticket', message, module: MODULE, subject, topic })
    if (!checked.success) {
      const found: Errors = {}
      for (const { path, message: text } of checked.error.issues) {
        const field = path[0] === 'subject' || path[0] === 'message' ? path[0] : 'form'
        found[field] ??= text
      }
      return setErrors(found)
    }
    setErrors({})
    void run(async () => {
      try {
        const ticket = await api('/support/tickets', supportTicketDetailSchema, { body: checked.data, method: 'POST' })
        onSent(ticket.id)
      } catch (error) {
        const fields = error instanceof ApiRequestError ? (error.fieldErrors ?? {}) : {}
        setErrors(fields.subject || fields.message ? { message: fields.message, subject: fields.subject } : { form: messageOf(error) })
      }
    })
  }

  return (
    <Page onBack={onBack} title="New request">
      <Box>
        <Choices label="What is it about?" onPress={setTopic} options={topics} value={topic} />
        <Input error={errors.subject} label="Subject" maxLength={120} onChangeText={setSubject} placeholder="A few words, such as: payout not received" value={subject} />
        <Input
          error={errors.message}
          label="Details"
          maxLength={2000}
          multiline
          onChangeText={setMessage}
          placeholder="What happened, and when? Add the order number if it is about an order."
          value={message}
        />
        {errors.form ? <Text tone="danger">{errors.form}</Text> : null}
        <Button busy={busy} label="Send" onPress={send} />
      </Box>
    </Page>
  )
}

function Conversation({ id, onBack }: { id: string; onBack: () => void }) {
  const load = useCallback(() => api(`/support/tickets/${id}`, supportTicketDetailSchema), [id])
  const { data: ticket, error, reload, change } = useLoad(load, REFRESH_MS)
  const [reply, setReply] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, run] = useBusy()
  const isClosed = ticket?.status === 'closed'

  const send = () => {
    const checked = replySchema.safeParse({ body: reply })
    if (!checked.success) return setProblem('Write a message.')
    setProblem('')
    void run(async () => {
      try {
        const next = await api(`/support/tickets/${id}/messages`, supportTicketDetailSchema, { body: checked.data, method: 'POST' })
        change(() => next)
        setReply('')
      } catch (e) {
        setProblem(messageOf(e))
        // It may have been closed a moment ago. The page then says so.
        void reload()
      }
    })
  }

  return (
    <Page
      bar={
        !ticket ? undefined : isClosed ? (
          <Text tone="muted">This request is closed. Open a new one if you still need help.</Text>
        ) : (
          <View style={styles.replyWrap}>
            {problem ? <Text size="caption" tone="danger">{problem}</Text> : null}
            <View style={styles.reply}>
              <TextInput
                accessibilityLabel="Your reply"
                editable={!busy}
                maxLength={2000}
                multiline
                onChangeText={setReply}
                placeholder="Write a reply"
                placeholderTextColor={colors.textMuted}
                style={styles.replyInput}
                value={reply}
              />
              <Pressable
                accessibilityLabel="Send the reply"
                accessibilityRole="button"
                accessibilityState={{ busy, disabled: busy || !reply.trim() }}
                disabled={busy || !reply.trim()}
                onPress={send}
                style={({ pressed }) => [styles.send, (pressed || busy || !reply.trim()) && styles.dim]}
              >
                {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Send color={colors.white} size={18} />}
              </Pressable>
            </View>
          </View>
        )
      }
      onBack={onBack}
      onRefresh={reload}
      title={ticket ? `Request ${ticket.number}` : 'Request'}
    >
      {!ticket ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Box>
            <Row>
              <Fill>
                <Strong>{ticket.subject}</Strong>
                <Text size="caption" tone="muted">{[ticket.topic, `opened ${when(ticket.createdAt)}`].filter(Boolean).join(' · ')}</Text>
              </Fill>
              <StatusTag status={ticket.status} />
            </Row>
          </Box>
          {/* The newest message is on top, so a reply that was just sent or received is seen without scrolling. */}
          <Heading>Messages, newest first</Heading>
          {[...ticket.messages].reverse().map((message) => (
            <Bubble key={message.id} message={message} />
          ))}
        </>
      )}
    </Page>
  )
}

/** The partner's own words on the right, the support team's on the left. */
function Bubble({ message }: { message: SupportMessageDto }) {
  const fromSupport = message.authorKind === 'staff'
  return (
    <View style={[styles.bubble, fromSupport ? styles.theirs : styles.mine]}>
      <NativeText style={styles.author}>{fromSupport ? message.authorName || 'Support' : 'You'} · {when(message.createdAt)}</NativeText>
      <NativeText style={styles.body}>{message.body}</NativeText>
    </View>
  )
}

const styles = StyleSheet.create({
  replyWrap: { gap: 4 },
  reply: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  replyInput: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    fontSize: fs.card,
    maxHeight: 120,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  // In a browser `flex: 0` would make the button zero wide, so each part is written out.
  send: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 22,
    flexBasis: 'auto',
    flexGrow: 0,
    flexShrink: 0,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  dim: { opacity: 0.55 },
  bubble: { borderRadius: 16, borderWidth: 1, gap: 4, maxWidth: '88%', paddingHorizontal: 12, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.soft, borderColor: colors.line },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderColor: colors.border },
  author: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  body: { color: colors.text, fontSize: fs.card },
})
