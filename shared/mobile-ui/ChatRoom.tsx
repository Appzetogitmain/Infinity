import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native'
import type { ChatDto, ChatInput } from '../contracts/healthcare'
import { colors, spacing } from '../tokens'

/** The server wants a UUID. It only has to differ from the other messages. */
const newMessageId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
/** Indian time, wherever the phone is. */
const timeOf = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(11, 16)

/** The messages of a chat consultation, for both apps. The app loads them again every few seconds and sends them. */
export function ChatRoom({ chat, title, waitingFor, accent, onSend, onLeave }: {
  chat: ChatDto
  title: string
  waitingFor: string
  accent: string
  /** Throws with words for the person when it did not work. */
  onSend: (message: ChatInput) => Promise<void>
  onLeave: () => void
}) {
  const [text, setText] = useState('')
  const [isSending, setSending] = useState(false)
  const [problem, setProblem] = useState('')
  const list = useRef<ScrollViewInstance>(null)
  /** The same text sent again after a lost connection has the same id, so it is kept once. */
  const sent = useRef({ id: '', text: '' })

  const send = async () => {
    const words = text.trim()
    if (!words || isSending) return
    if (sent.current.text !== words) sent.current = { id: newMessageId(), text: words }
    setSending(true)
    setProblem('')
    try {
      await onSend({ ...sent.current })
      sent.current = { id: '', text: '' }
      setText('')
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'It was not sent. Please try again.')
    } finally {
      setSending(false)
    }
  }
  const isAlone = chat.canWrite && !chat.messages.some(({ isMine }) => !isMine)
  const isBlocked = isSending || !text.trim()
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.page}>
      <View style={[styles.top, { backgroundColor: accent }]}>
        <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={onLeave} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })} ref={list}>
        <Text style={styles.note}>Messages are kept encrypted. Only you and the other side can read them. In an emergency call 112 or 108.</Text>
        {chat.messages.map((one) => (
          <View accessibilityLabel={`${one.isMine ? 'You' : 'Other side'}: ${one.text}`} accessible key={one.id} style={[styles.message, one.isMine ? [styles.mine, { backgroundColor: accent }] : styles.theirs]}>
            <Text style={[styles.text, one.isMine && styles.mineText]}>{one.text}</Text>
            <Text style={[styles.time, one.isMine && styles.mineText]}>{timeOf(one.at)}</Text>
          </View>
        ))}
        {isAlone && <Text style={styles.note}>Waiting for {waitingFor}</Text>}
        {!chat.canWrite && <Text style={styles.note}>{chat.messages.length ? 'This chat is over.' : 'Nothing was written here.'}</Text>}
      </ScrollView>
      {problem !== '' && <Text accessibilityLiveRegion="polite" style={styles.problem}>{problem}</Text>}
      {chat.canWrite && (
        <View style={styles.bar}>
          <TextInput accessibilityLabel="Message" maxLength={2000} multiline onChangeText={setText} placeholder="Write a message" placeholderTextColor="#667085" style={styles.input} value={text} />
          <Pressable accessibilityRole="button" accessibilityState={{ busy: isSending, disabled: isBlocked }} disabled={isBlocked} onPress={() => void send()} style={[styles.send, { backgroundColor: accent }, isBlocked && styles.off]}>
            <Text style={styles.sendText}>{isSending ? 'Sending' : 'Send'}</Text>
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#F4F7F7', flex: 1 },
  top: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, padding: spacing.lg, paddingTop: 48 },
  back: { alignItems: 'center', justifyContent: 'center', minHeight: 32, minWidth: 32 },
  backText: { color: '#FFFFFF', fontSize: 32, lineHeight: 34 },
  title: { color: '#FFFFFF', flex: 1, fontSize: 18, fontWeight: '700' },
  list: { flexGrow: 1, gap: spacing.sm, padding: spacing.lg },
  note: { color: '#526160', fontSize: 13, textAlign: 'center' },
  message: { borderRadius: 16, gap: 4, maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF' },
  text: { color: '#12211F', fontSize: 15 },
  mineText: { color: '#FFFFFF' },
  time: { alignSelf: 'flex-end', color: '#526160', fontSize: 11 },
  problem: { color: colors.danger, fontSize: 14, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  bar: { alignItems: 'flex-end', backgroundColor: '#FFFFFF', flexDirection: 'row', gap: spacing.sm, padding: spacing.md, paddingBottom: 28 },
  input: { backgroundColor: '#F4F7F7', borderRadius: 22, color: '#12211F', flex: 1, fontSize: 15, maxHeight: 120, minHeight: 44, paddingHorizontal: 16, paddingVertical: 10 },
  send: { alignItems: 'center', borderRadius: 22, justifyContent: 'center', minHeight: 44, paddingHorizontal: 18 },
  sendText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  off: { opacity: 0.5 },
})
