import { useCallback, useState } from 'react'
import { Alert, Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { messageSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { showTime } from '../../format'
import { Chip, Chips, Page, Problem, SmallButton, State, Words, styles as shared } from '../../parts'
import { Field, Label, color } from '../../ui'
import { useAction, useLoad } from '../../useLoad'
import { icons } from './icons'
import { isOver, newId } from './model'
import { useTaxi } from './store'

const listSchema = z.array(messageSchema)

/** Messages with the customer, the newest first, until the trip ends. */
export function Chat({ id, ride }: { id: string; ride: RideDto | null }) {
  const { back, config } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const path = `/mobility/driver/rides/${id}/messages`
  const load = useCallback(() => api(path, listSchema), [path])
  const isOpen = ride !== null && !isOver(ride)
  const { data: messages, error, reload } = useLoad(load, isOpen ? 5_000 : 0)
  const { busy, error: refused, run } = useAction()
  const [words, setWords] = useState('')
  // The same words keep their id until they arrive, so trying again never sends them twice.
  const [draft, setDraft] = useState({ id: '', text: '' })
  const phone = isOpen ? ride.customer.phone : null

  const send = async (message: string) => {
    const text = message.trim()
    if (!text || busy) return
    const next = draft.text === text ? draft : { id: newId(), text }
    setDraft(next)
    const isSent = await run(async () => {
      await api(path, listSchema, { body: next, method: 'POST' })
      await reload()
    })
    if (!isSent) return
    setDraft({ id: '', text: '' })
    if (message === words) setWords('')
  }

  return (
    <Page
      footer={
        <View style={[styles.footer, { paddingBottom: bottom + 14 }]}>
          {isOpen ? (
            <>
              <Problem text={refused} />
              <Chips>
                {config?.quickMessages.map((one) => (
                  <Chip disabled={busy} key={one} label={one} onPress={() => void send(one)} />
                ))}
              </Chips>
              <Field label="Message" maxLength={500} onChangeText={setWords} onSubmitEditing={() => void send(words)} returnKeyType="send" valid={false} value={words} />
              <SmallButton disabled={busy || !words.trim()} icon={icons.send} label="Send" onPress={() => void send(words)} />
            </>
          ) : (
            <Words>The trip is over, so this chat is closed.</Words>
          )}
        </View>
      }
      onBack={back}
      right={
        phone !== null && (
          <View>
            <SmallButton
              icon={icons.phone}
              label="Call"
              onPress={() =>
                void Linking.openURL(`tel:+91${phone}`).catch(() => Alert.alert('Could not open the phone', 'Please try again.'))
              }
            />
          </View>
        )
      }
      subtitle="Write only when you stand still"
      title={ride?.customer.name || 'Messages'}
    >
      {!messages && <State error={error} onRetry={() => void reload()} />}
      {messages?.length === 0 && <Words>No messages yet.</Words>}
      {messages && [...messages].reverse().map((message) => (
        <View key={message.id} style={[styles.message, message.isMine && styles.mine]}>
          <Words>{message.text}</Words>
          <Label style={shared.muted}>
            {showTime(new Date(message.createdAt))}
            {message.isMine && (message.isSeen ? ' · Seen' : ' · Sent')}
          </Label>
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
