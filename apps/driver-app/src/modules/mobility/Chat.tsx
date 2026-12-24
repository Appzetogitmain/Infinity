import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { messageSchema } from '@shared/contracts/mobility'
import { api } from '../../api'
import { showTime } from '../../format'
import { Chip, Chips, Page, Problem, SmallButton, State, Words, styles as shared } from '../../parts'
import { Field, Label, color } from '../../ui'
import { useAction, useLoad } from '../../useLoad'
import { icons } from './icons'
import { useTaxi } from './store'

const listSchema = z.array(messageSchema)
const quick = ['I am on the way', 'I am at the pickup', 'Traffic, 5 more minutes', 'Please come out']

/** Messages with the customer, the newest first, until the trip ends. */
export function Chat({ id }: { id: string }) {
  const { back } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const path = `/mobility/driver/rides/${id}/messages`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data: messages, error, reload } = useLoad(load, 5_000)
  const { busy, error: refused, run } = useAction()
  const [words, setWords] = useState('')

  const send = async (message: string) => {
    if (!message.trim() || busy) return
    const isSent = await run(async () => {
      await api(path, listSchema, { body: { text: message.trim() }, method: 'POST' })
      await reload()
    })
    if (isSent) setWords('')
  }

  return (
    <Page
      footer={
        <View style={[styles.footer, { paddingBottom: bottom + 14 }]}>
          <Problem text={refused} />
          <Chips>
            {quick.map((one) => (
              <Chip disabled={busy} key={one} label={one} onPress={() => void send(one)} />
            ))}
          </Chips>
          <Field label="Message" maxLength={500} onChangeText={setWords} onSubmitEditing={() => void send(words)} returnKeyType="send" valid={false} value={words} />
          <SmallButton disabled={busy || !words.trim()} icon={icons.send} label="Send" onPress={() => void send(words)} />
        </View>
      }
      onBack={back}
      subtitle="Write only when you stand still"
      title="Messages"
    >
      {!messages && <State error={error} onRetry={() => void reload()} />}
      {messages?.length === 0 && <Words>No messages yet.</Words>}
      {messages && [...messages].reverse().map((message) => (
        <View key={message.id} style={[styles.message, message.isMine && styles.mine]}>
          <Words>{message.text}</Words>
          <Label style={shared.muted}>{showTime(new Date(message.createdAt))}</Label>
        </View>
      ))}
    </Page>
  )
}

const styles = StyleSheet.create({
  message: { alignSelf: 'flex-start', backgroundColor: color.white, borderRadius: 18, maxWidth: '84%', paddingHorizontal: 14, paddingVertical: 9 },
  mine: { alignSelf: 'flex-end', backgroundColor: color.tint },
  footer: { backgroundColor: color.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 12, padding: 16 },
})
