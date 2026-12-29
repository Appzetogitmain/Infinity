import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { User } from '../../auth'
import { Loading, Page } from '../../kit/parts'
import { openSession } from './doormeets/bridge'
import { start } from './doormeets/web/navigate'
import { WebApp } from './doormeets/web/WebApp'

/** Home Service & Repairs (M04) for customers. Opens from its card on the home page. */
export function HomeServicesModule({ user, onClose }: { user: User; onClose: () => void }) {
  const [isReady, setReady] = useState(false)
  useEffect(() => {
    let isOpen = true
    void openSession(user).finally(() => {
      if (!isOpen) return
      start(onClose)
      setReady(true)
    })
    return () => {
      isOpen = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- the module opens once
  if (!isReady) {
    return (
      <Page>
        <Loading />
      </Page>
    )
  }
  return (
    <View style={StyleSheet.absoluteFill}>
      <WebApp />
    </View>
  )
}
