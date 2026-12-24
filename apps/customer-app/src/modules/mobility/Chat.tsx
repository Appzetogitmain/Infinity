import { useCallback, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { z } from 'zod'
import { messageSchema } from '@shared/contracts/mobility'
import { api } from '../../api'
import { color } from '../../ui'
import { showTime } from './model'
import { Chip, Chips, Failed, Field, Footer, Header, IconButton, Loading, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { useAction, useLoad } from './useLoad'

const listSchema = z.array(messageSchema)
const quick = ['I am at the pickup', 'Please wait 2 minutes', 'Where are you?', 'I am coming']

/** Messages with the driver, until the ride ends. */
export function Chat({ id }: { id: string }) {
  const { back } = useTaxi()
  const path = `/mobility/rides/${id}/messages`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data: messages, error, reload } = useLoad(load, 5_000)
  const { busy, error: refused, run } = useAction()
  const [words, setWords] = useState('')
  const list = useRef<ScrollViewInstance>(null)

  const send = async (message: string) => {
    if (!message.trim() || busy) return
    const isSent = await run(async () => {
      await api(path, listSchema, { body: { text: message.trim() }, method: 'POST' })
      await reload()
    })
    if (isSent) setWords('')
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <Header onBack={back} title="Messages" />
      {messages ? (
        <ScrollView
          contentContainerStyle={box.content}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ref={list}
          style={box.fill}
        >
          {messages.length === 0 && <Words>Write to your driver. Never share payment codes or passwords.</Words>}
          {messages.map((message) => (
            <View key={message.id} style={[styles.message, message.isMine && styles.mine]}>
              <Words style={message.isMine ? styles.mineText : styles.text}>{message.text}</Words>
              <Words style={[text.small, message.isMine && styles.mineTime]}>{showTime(new Date(message.createdAt))}</Words>
            </View>
          ))}
        </ScrollView>
      ) : (
        <View style={box.fill}>{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</View>
      )}
      <Footer error={refused}>
        <View>
          <Chips>
            {quick.map((one) => (
              <Chip key={one} label={one} onPress={() => void send(one)} />
            ))}
          </Chips>
        </View>
        <View style={styles.write}>
          <Field label="Message" maxLength={500} onChangeText={setWords} onSubmitEditing={() => void send(words)} returnKeyType="send" style={box.fill} value={words} />
          <IconButton icon={icons.send} label="Send" onPress={() => void send(words)} style={styles.send} tint={color.white} />
        </View>
      </Footer>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  message: {
    alignSelf: 'flex-start',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: '82%',
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  mine: { alignSelf: 'flex-end', backgroundColor: color.purple, borderColor: color.purple },
  text: { color: color.text, fontSize: 15 },
  mineText: { color: color.white, fontSize: 15 },
  mineTime: { color: '#DCCFFF' },
  write: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
  send: { backgroundColor: color.purple, borderRadius: 24, height: 48, width: 48 },
})
