import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { entryCodeSchema } from '@shared/contracts/fitness'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { Btn, Failed, Loading, Sheet, text, v, Words } from './parts'
import { useTimeLeft } from './Pay'

/** "Show entry code" and the sheet with it. `onClose` reads the booking again: it may have been used. */
export function EntryCode({ kind, id, onClose }: { kind: 'booking' | 'membership'; id: string; onClose: () => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const close = () => {
    setIsOpen(false)
    onClose()
  }
  return (
    <>
      <Btn label="Show entry code" onPress={() => setIsOpen(true)} />
      {isOpen && (
        <Sheet onClose={close} title="Entry code">
          <Code id={id} kind={kind} />
        </Sheet>
      )}
    </>
  )
}

/** Codes live for a minute, so a new one is asked for a little before that. */
function Code({ kind, id }: { kind: 'booking' | 'membership'; id: string }) {
  const load = useCallback(async () => {
    const { code, expiresInSeconds } = await api('/fitness/entry-code', entryCodeSchema, { body: { id, kind }, method: 'POST' })
    return { code, until: new Date(Date.now() + (expiresInSeconds - 5) * 1000).toISOString() }
  }, [id, kind])
  const { data, error, reload } = useLoad(load)
  const until = data?.until
  useEffect(() => {
    if (!until || error) return
    const timer = setTimeout(() => void reload(), Math.max(0, Date.parse(until) - Date.now()))
    return () => clearTimeout(timer)
  }, [error, reload, until])
  const left = useTimeLeft(until ?? null)
  if (error) return <Failed error={error} onRetry={() => void reload()} />
  if (!data) return <Loading />
  return (
    <View style={styles.page}>
      <Label accessibilityLabel={data.code.split('').join(' ')} style={styles.code}>{`${data.code.slice(0, 3)} ${data.code.slice(3)}`}</Label>
      <Words style={text.small}>{left ? `Changes in ${left}` : 'Getting a new code...'}</Words>
      <Words style={styles.words}>Tell this code to the person at the entrance. It works once, so a picture of it is no use to anyone.</Words>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', gap: 10, paddingVertical: 12 },
  code: { backgroundColor: v.tint, borderRadius: 20, color: v.dark, fontSize: 44, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: 4, overflow: 'hidden', paddingHorizontal: 24, paddingVertical: 16 },
  words: { textAlign: 'center' },
})
