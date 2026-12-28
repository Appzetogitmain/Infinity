import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { AppState, StyleSheet, Text as NativeText, useWindowDimensions, View } from 'react-native'
import { diningSchema } from '@shared/contracts/food/dining'
import type { DiningDto } from '@shared/contracts/food/dining'
import { Clock, Lock, Send } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Button, Failed, Loading, Page, useSay } from '../../../ui'
import { messageOf, useBusy } from '../../../useLoad'
import type { useLoad } from '../../../useLoad'
import { lockText } from './model'

/** While the owner looks at the waiting request, the approval opens the tab within this time. */
const WAITING_MS = 4_000

/** The Dining tab until an admin approves it: the owner asks for dining here and sees the answer. */
export function Locked({ action, shopId, dining }: { action: ReactNode; shopId: string; dining: ReturnType<typeof useLoad<DiningDto>> }) {
  const say = useSay()
  const { height } = useWindowDimensions()
  const [isBusy, run] = useBusy()
  const { data, error, reload, change } = dining
  const isWaiting = data?.access === 'requested'

  useEffect(() => {
    if (!isWaiting) return
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void reload()
    }, WAITING_MS)
    return () => clearInterval(timer)
  }, [isWaiting, reload])

  const ask = () =>
    void run(async () => {
      try {
        const next = await api(`/food/partner/restaurants/${shopId}/dining/request`, diningSchema, { method: 'POST' })
        change(() => next)
      } catch (e) {
        say(messageOf(e))
      }
    })

  const Icon = isWaiting ? Clock : Lock
  const words = data && lockText(data)
  return (
    <Page action={action} flush onRefresh={reload} title="Dining">
      {!words ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <View style={[styles.center, { minHeight: height * 0.62 }]}>
          <View style={styles.art}>
            <Icon color={colors.accent} size={40} />
          </View>
          <NativeText accessibilityRole="header" style={styles.title}>{words.title}</NativeText>
          <NativeText style={styles.text}>{words.text}</NativeText>
          {words.button !== '' && (
            <View style={styles.button}>
              <Button busy={isBusy} icon={Send} label={words.button} onPress={ask} />
            </View>
          )}
        </View>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 12, justifyContent: 'center', paddingHorizontal: 20 },
  art: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 48, height: 96, justifyContent: 'center', marginBottom: 6, width: 96 },
  title: { color: colors.text, fontSize: fs.title, fontWeight: '700', textAlign: 'center' },
  text: { color: colors.textSecondary, fontSize: fs.body, lineHeight: 21, textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: 10 },
})
