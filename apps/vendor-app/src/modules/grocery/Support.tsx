import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { openTicketSchema, replySchema, supportTicketDetailSchema, supportTicketSchema } from '@shared/contracts/support'
import type { SupportMessageDto, SupportStatus, SupportTicketDto } from '@shared/contracts/support'
import { LifeBuoy, Send } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Loading, Page, Row, Strong, Tag, Text } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { useLive } from './live'
import { ago, showDate } from './model'

const listSchema = z.array(supportTicketSchema)
const loadTickets = () => api('/support/tickets?module=grocery', listSchema)
/** An open conversation is read again this often, so a reply from support shows without a pull. */
const CHAT_REFRESH = 10_000

const topics = ['Orders', 'Products and stock', 'Payments', 'Store details', 'App problem', 'Other'].map((topic) => [topic, topic] as const)
const statuses: Record<SupportStatus, { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' }> = {
  open: { label: 'Open', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
}

type Open = { name: 'list' } | { name: 'new' } | { name: 'ticket'; id: string }

/** Help and support: the seller's requests, a form for a new one, and the conversation of each. */
export function SupportPages({ store, onBack }: { store: OwnedStoreDto; onBack: () => void }) {
  const [open, setOpen] = useState<Open>({ name: 'list' })
  const toList = useCallback(() => setOpen({ name: 'list' }), [])
  const isInside = open.name !== 'list'

  // The phone's back button first goes back to the list. It is added last, so it is asked first.
  useEffect(() => {
    if (!isInside) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      toList()
      return true
    })
    return () => button.remove()
  }, [isInside, toList])

  if (open.name === 'new') return <NewRequest onBack={toList} onDone={(id) => setOpen({ id, name: 'ticket' })} store={store} />
  if (open.name === 'ticket') return <TicketPage id={open.id} key={open.id} onBack={toList} />
  return <Tickets onBack={onBack} onNew={() => setOpen({ name: 'new' })} onOpen={(id) => setOpen({ id, name: 'ticket' })} />
}

function Tickets({ onBack, onNew, onOpen }: { onBack: () => void; onNew: () => void; onOpen: (id: string) => void }) {
  const { data: tickets, error, reload } = useLive(loadTickets, 30_000)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Help and support">
      <Button label="New request" onPress={onNew} />
      {!tickets && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {tickets && error && <Text tone="danger">{error}</Text>}
      {tickets && tickets.length === 0 && <Empty icon={LifeBuoy}>You have not asked for help yet. Tell us what went wrong and we will answer here.</Empty>}
      {tickets?.map((ticket) => (
        <Box key={ticket.id} onPress={() => onOpen(ticket.id)}>
          <Row>
            <Fill>
              <Strong>{ticket.subject}</Strong>
              <Text size="caption" tone="muted">{[ticket.number, ticket.topic].filter(Boolean).join(' · ')}</Text>
            </Fill>
            <StatusTag status={ticket.status} />
          </Row>
          <Text size="caption" tone="muted">Last message: {ago(ticket.lastMessageAt)}</Text>
        </Box>
      ))}
    </Page>
  )
}

const StatusTag = ({ status }: { status: SupportTicketDto['status'] }) => (
  <View style={styles.tag}>
    <Tag label={statuses[status].label} tone={statuses[status].tone} />
  </View>
)

function NewRequest({ store, onBack, onDone }: { store: OwnedStoreDto; onBack: () => void; onDone: (id: string) => void }) {
  const [topic, setTopic] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState('')
  const [busy, run] = useBusy()

  const send = () =>
    run(async () => {
      // The store goes with it, because one login can have several.
      const checked = openTicketSchema.safeParse({ kind: 'ticket', message, module: 'grocery', subject, subjectId: store.id, subjectType: 'store', topic })
      const found = Object.fromEntries((checked.error?.issues ?? []).map(({ path, message: text }) => [String(path[0]), text]))
      if (!topic) found.topic = 'Choose what it is about.'
      setErrors(found)
      setFailed('')
      if (!checked.success || found.topic) return
      try {
        const ticket = await api('/support/tickets', supportTicketDetailSchema, { body: checked.data, method: 'POST' })
        onDone(ticket.id)
      } catch (e) {
        setFailed(messageOf(e))
      }
    })

  return (
    <Page onBack={onBack} title="New request">
      <Text tone="muted">This request is about {store.name}. Our support team answers here in the app.</Text>
      <Choices label="Topic" onPress={setTopic} options={topics} value={topic} />
      {errors.topic ? <Text size="caption" tone="danger">{errors.topic}</Text> : null}
      <Input error={errors.subject} label="Subject" maxLength={120} onChangeText={setSubject} placeholder="A few words, such as: Order not shown" value={subject} />
      <Input error={errors.message} label="Details" maxLength={2000} multiline onChangeText={setMessage} placeholder="What happened? Add the order number if it is about an order." value={message} />
      {failed !== '' && <Text tone="danger">{failed}</Text>}
      <Button busy={busy} label="Send request" onPress={() => void send()} />
    </Page>
  )
}

function TicketPage({ id, onBack }: { id: string; onBack: () => void }) {
  const path = `/support/tickets/${id}`
  const load = useCallback(() => api(path, supportTicketDetailSchema), [path])
  const { data: ticket, error, reload } = useLive(load, CHAT_REFRESH)
  const [text, setText] = useState('')
  const [failed, setFailed] = useState('')
  const [busy, run] = useBusy()
  const reply = replySchema.safeParse({ body: text })
  const isClosed = ticket?.status === 'closed'

  const send = () =>
    run(async () => {
      if (!reply.success) return
      setFailed('')
      try {
        await api(`${path}/messages`, supportTicketDetailSchema, { body: reply.data, method: 'POST' })
        setText('')
      } catch (e) {
        setFailed(messageOf(e))
      }
      // Also after a refusal: the ticket may have been closed in the meantime.
      await reload()
    })

  return (
    <Page
      bar={
        ticket && !isClosed ? (
          <View style={styles.replyBox}>
            {failed !== '' && <Text size="caption" tone="danger">{failed}</Text>}
            <View style={styles.reply}>
              <Fill>
                <Input label={ticket.status === 'resolved' ? 'Reply to open it again' : 'Your reply'} maxLength={2000} onChangeText={setText} value={text} />
              </Fill>
              <Pressable
                accessibilityLabel="Send reply"
                accessibilityRole="button"
                accessibilityState={{ busy, disabled: busy || !reply.success }}
                disabled={busy || !reply.success}
                onPress={() => void send()}
                style={[styles.send, (busy || !reply.success) && styles.dim]}
              >
                <Send color={colors.white} size={18} />
              </Pressable>
            </View>
          </View>
        ) : undefined
      }
      onBack={onBack}
      onRefresh={reload}
      title={ticket ? `Request ${ticket.number}` : 'Request'}
    >
      {!ticket && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {ticket && error && <Text tone="danger">{error}</Text>}
      {ticket && (
        <>
          <Box>
            <Row>
              <Fill>
                <Strong>{ticket.subject}</Strong>
                <Text size="caption" tone="muted">{[ticket.topic, `Opened ${showDate(ticket.createdAt)}`].filter(Boolean).join(' · ')}</Text>
              </Fill>
              <StatusTag status={ticket.status} />
            </Row>
          </Box>
          {ticket.messages.map((message) => (
            <Message key={message.id} message={message} />
          ))}
          {isClosed && <Text tone="muted">This request is closed and takes no more replies. Open a new request if you still need help.</Text>}
        </>
      )}
    </Page>
  )
}

/** The seller's own messages are on the right, the answers of support on the left. */
function Message({ message }: { message: SupportMessageDto }) {
  const fromSupport = message.authorKind === 'staff'
  return (
    <View style={[styles.bubble, fromSupport ? styles.theirs : styles.mine]}>
      <NativeText style={styles.author}>{fromSupport ? message.authorName || 'Support' : 'You'} · {showDate(message.createdAt)}</NativeText>
      <NativeText style={styles.body}>{message.body}</NativeText>
      {message.photo !== '' && <Image accessibilityLabel="Photo sent with this message" source={{ uri: photoUrl(message.photo) }} style={styles.photo} />}
    </View>
  )
}

const styles = StyleSheet.create({
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  tag: { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 },
  replyBox: { gap: 4 },
  reply: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  send: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 24, flexBasis: 'auto', flexGrow: 0, flexShrink: 0, height: 48, justifyContent: 'center', width: 48 },
  dim: { opacity: 0.45 },
  bubble: { borderRadius: 18, borderWidth: 1, gap: 4, maxWidth: '88%', padding: 12 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.soft, borderColor: colors.line },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderColor: colors.border },
  author: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  body: { color: colors.text, fontSize: fs.card },
  photo: { aspectRatio: 1.5, borderRadius: 12, width: 220 },
})
