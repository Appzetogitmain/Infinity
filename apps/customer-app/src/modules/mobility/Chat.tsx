import { useCallback, useRef, useState } from 'react'
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { messageSchema, rideSchema } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Icon, Label, color, themed } from '../../ui'
import { showTime } from './model'
import { Avatar, Chip, Chips, Failed, IconButton, Loading, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { useLoad } from './useLoad'

const listSchema = z.array(messageSchema)
/** A message on its way to the server. It has its id already, so sending it again never makes two. */
type Draft = { id: string; text: string; hasFailed: boolean }
const canChat = ['accepted', 'arriving', 'started', 'arrived']

/** Random and in the shape the server wants. It only has to differ from the other messages. */
const newId = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))

/** Messages with the driver, until the ride ends. */
export function Chat({ id }: { id: string }) {
  const { back, config } = useTaxi()
  const { top, bottom } = useSafeAreaInsets()
  const path = `/mobility/rides/${id}/messages`
  const { data: messages, error, reload } = useLoad(useCallback(() => api(path, listSchema), [path]), 5_000)
  const { data: ride } = useLoad(useCallback(() => api(`/mobility/rides/${id}`, rideSchema), [id]), 15_000)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [words, setWords] = useState('')
  const list = useRef<ScrollViewInstance>(null)
  const driver = ride?.driver
  const isClosed = ride !== undefined && !canChat.includes(ride.status)
  const name = driver?.name.split(' ')[0] ?? 'your driver'

  const send = async (draft: Draft) => {
    setDrafts((now) => [...now.filter((one) => one.id !== draft.id), { ...draft, hasFailed: false }])
    try {
      await api(path, listSchema, { body: { id: draft.id, text: draft.text }, method: 'POST' })
      await reload()
      setDrafts((now) => now.filter((one) => one.id !== draft.id))
    } catch {
      setDrafts((now) => now.map((one) => (one.id === draft.id ? { ...one, hasFailed: true } : one)))
    }
  }
  const write = (message: string) => {
    const trimmed = message.trim()
    if (!trimmed) return
    setWords('')
    void send({ hasFailed: false, id: newId(), text: trimmed })
  }

  const sent = new Set(messages?.map((message) => message.id))
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <View style={[styles.bar, { paddingTop: top + 8 }]}>
        <IconButton icon={icons.chevron} label="Back" onPress={back} style={styles.back} />
        <Avatar name={driver?.name ?? '?'} size={42} />
        <View style={box.fill}>
          <Label accessibilityRole="header" style={text.strong}>
            {driver?.name ?? 'Your driver'}
          </Label>
          <Label style={text.small}>{driver ? `${driver.vehicleNumber} · ${ride?.vehicle}` : ''}</Label>
        </View>
        {driver && !isClosed && (
          <IconButton icon={icons.phone} label={`Call ${driver.name}`} onPress={() => void Linking.openURL(`tel:+91${driver.phone}`)} style={styles.call} tint={color.white} />
        )}
      </View>

      {messages ? (
        <ScrollView
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ref={list}
          style={box.fill}
        >
          {messages.length === 0 && drafts.length === 0 && (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Icon size={30} source={icons.chat} tint={color.brand} />
              </View>
              <Words style={text.strong}>Say hello to {name}</Words>
              <Words style={styles.emptyText}>Tell them where you are waiting. Never share payment codes or passwords.</Words>
            </View>
          )}
          {messages.map((message) => (
            <View key={message.id} style={[styles.message, message.isMine && styles.mine]}>
              <Words style={message.isMine ? styles.mineText : styles.text}>{message.text}</Words>
              <View style={styles.when}>
                <Label style={[styles.time, message.isMine && styles.mineTime]}>{showTime(new Date(message.createdAt))}</Label>
                {message.isMine && (
                  <View accessibilityLabel={message.isSeen ? 'Seen' : 'Sent'} accessible>
                    <Icon size={14} source={message.isSeen ? icons.seen : icons.check} tint={message.isSeen ? color.yellow : '#FFFFFFB3'} />
                  </View>
                )}
              </View>
            </View>
          ))}
          {drafts
            .filter((draft) => !sent.has(draft.id))
            .map((draft) => (
              <Pressable
                accessibilityRole="button"
                disabled={!draft.hasFailed}
                key={draft.id}
                onPress={() => void send(draft)}
                style={[styles.message, styles.mine, draft.hasFailed && styles.failed]}
              >
                <Words style={styles.mineText}>{draft.text}</Words>
                <View style={styles.when}>
                  {draft.hasFailed ? (
                    <Label style={styles.mineTime}>Not sent. Tap to retry</Label>
                  ) : (
                    <Icon size={13} source={icons.clock} tint="#FFFFFFB3" />
                  )}
                </View>
              </Pressable>
            ))}
        </ScrollView>
      ) : (
        <View style={box.fill}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</View>
      )}

      {isClosed ? (
        <View style={[styles.closed, { paddingBottom: bottom + 16 }]}>
          <Icon size={17} source={icons.lock} tint={color.textMuted} />
          <Words>This chat has ended with the ride.</Words>
        </View>
      ) : (
        <View style={[styles.footer, { paddingBottom: bottom + 10 }]}>
          <Chips>
            {config?.quickMessages.map((one) => (
              <Chip key={one} label={one} onPress={() => write(one)} />
            ))}
          </Chips>
          <View style={styles.write}>
            <TextInput
              accessibilityLabel="Message"
              cursorColor={color.brand}
              maxFontSizeMultiplier={1.2}
              maxLength={500}
              multiline
              onChangeText={setWords}
              placeholder={`Message ${name}`}
              placeholderTextColor="#8A99A3"
              style={styles.input}
              value={words}
            />
            <Pressable
              accessibilityLabel="Send"
              accessibilityRole="button"
              disabled={!words.trim()}
              onPress={() => write(words)}
              style={({ pressed }) => [styles.send, (pressed || !words.trim()) && styles.pressed]}
            >
              <Icon size={20} source={icons.send} tint={color.white} />
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.5 },
  bar: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 10,
    paddingHorizontal: 12,
  },
  back: { transform: [{ rotate: '90deg' }] },
  call: { backgroundColor: color.success },
  list: { flexGrow: 1, gap: 8, justifyContent: 'flex-end', padding: 16 },
  empty: { alignItems: 'center', flex: 1, gap: 6, justifyContent: 'center', padding: 24 },
  emptyIcon: { alignItems: 'center', backgroundColor: color.field, borderRadius: 32, height: 64, justifyContent: 'center', width: 64 },
  emptyText: { textAlign: 'center' },
  message: {
    alignSelf: 'flex-start',
    backgroundColor: color.white,
    borderBottomLeftRadius: 5,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  mine: { alignSelf: 'flex-end', backgroundColor: color.brand, borderBottomLeftRadius: 18, borderBottomRightRadius: 5, borderColor: color.brand },
  failed: { backgroundColor: color.red, borderColor: color.red },
  text: { color: color.text, fontSize: 15 },
  mineText: { color: color.white, fontSize: 15 },
  when: { alignItems: 'center', alignSelf: 'flex-end', flexDirection: 'row', gap: 4 },
  time: { color: color.textMuted, fontSize: 11 },
  mineTime: { color: '#FFFFFFCC', fontSize: 11 },
  closed: { alignItems: 'center', backgroundColor: color.white, borderTopColor: color.line, borderTopWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', paddingTop: 16 },
  footer: { backgroundColor: color.white, borderTopColor: color.line, borderTopWidth: 1, gap: 10, paddingHorizontal: 16, paddingTop: 10 },
  write: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
  input: {
    backgroundColor: color.field,
    borderRadius: 24,
    color: color.text,
    flex: 1,
    fontSize: 15,
    maxHeight: 110,
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  send: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
}))
