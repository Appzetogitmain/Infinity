/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { use, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { hsPlansSchema } from '@shared/contracts/home-services'
import { api } from '../../api'
import { Press, icons } from '../../kit/parts'
import { messageOf, useLoad } from '../../kit/useLoad'
import { t } from '../../language'
import { phonePoint } from '../../PlaceSearch'
import { Icon } from '../../ui'
import { CustomerContext } from './customer'
import doormeets from './doormeets/web-app/services/api'
import BottomNav from './doormeets/web-app/modules/user/components/layout/BottomNav'
import { go } from './doormeets/web/navigate'
import { Header, Words, box, teal, text } from './look'

const calendar = require('./images/calendar.png') as number
const help = require('../../images/help.png') as number
const shield = require('../../images/shield.png') as number
const ticket = require('../../images/document.png') as number

const fetchPlans = () => api('/home-services/plans', hsPlansSchema)
/** The page already lies below the status bar. */
const noInsets = { bottom: 0, left: 0, right: 0, top: 0 }

/** What belongs to this customer in Home Service. The name and phone are changed in the profile of the app. */
export default function HomeAccount() {
  const user = use(CustomerContext)
  const { data: plans } = useLoad(fetchPlans)
  const rows: [number, string, string, string][] = [
    [calendar, 'My bookings', 'Coming up and before', '/user/my-bookings'],
    ...(plans?.length ? [[icons.star, 'My plans', 'Plans you can join', '/user/my-plan'] as [number, string, string, string]] : []),
    [icons.wallet, 'My wallet', 'Balance and vouchers', '/user/wallet'],
    [icons.pin, 'My addresses', 'Where we come to work', '/user/manage-addresses'],
    [help, 'Help center', 'Questions and answers', '/user/help-support'],
    [ticket, 'Support tickets', 'Write to us about a problem', '/user/support-tickets'],
  ]
  return (
    <SafeAreaInsetsContext.Provider value={noInsets}>
      <View style={styles.page}>
        <Header onBack={() => go(-1)} right={<EmergencyButton />} title="Profile" />
        <View style={box.content}>
          <View style={[box.card, box.row]}>
            <View style={styles.face}><Icon size={24} source={icons.person} tint={teal.white} /></View>
            <View style={box.fill}>
              <Words style={styles.name}>{user?.name ?? ''}</Words>
              <Words>{user ? `+91 ${user.phone}` : ''}</Words>
            </View>
          </View>
          <View style={[box.card, styles.list]}>
            {rows.map(([icon, title, note, path]) => (
              <Press key={path} onPress={() => go(path)} style={styles.row}>
                <View style={styles.icon}><Icon size={18} source={icon} tint={teal.brand} /></View>
                <View style={box.fill}>
                  <Words style={text.strong}>{title}</Words>
                  <Words style={text.small}>{note}</Words>
                </View>
                <View style={styles.forward}><Icon size={16} source={icons.chevron} tint={teal.sub} /></View>
              </Press>
            ))}
          </View>
        </View>
      </View>
      <BottomNav />
    </SafeAreaInsetsContext.Provider>
  )
}

/** Calls our team when something is wrong during a visit. Asks first, so a slip of the finger sends nothing. */
function EmergencyButton() {
  const [isBusy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      // The alert matters more than the place, so it does not wait long for that.
      const point = await Promise.race([phonePoint().catch(() => undefined), new Promise<undefined>((done) => { setTimeout(() => done(undefined), 5000) })])
      await doormeets.post('/users/sos', { lat: point?.latitude ?? null, lng: point?.longitude ?? null })
      Alert.alert(t('Alert sent'), t('Our team will contact you shortly.'))
    } catch (error) {
      Alert.alert(t('The alert was not sent'), `${messageOf(error)} ${t('In danger, call 112.')}`)
    } finally {
      setBusy(false)
    }
  }
  const ask = () =>
    Alert.alert(t('Emergency'), t('Send an alert with your location to our team?'), [
      { style: 'cancel', text: t('Cancel') },
      { onPress: () => void send(), style: 'destructive', text: t('Send alert') },
    ])
  return (
    <Press accessibilityLabel="Emergency" disabled={isBusy} onPress={ask} style={styles.alarm}>
      <Icon size={18} source={shield} tint={teal.danger} />
    </Press>
  )
}

const styles = StyleSheet.create({
  page: { paddingBottom: 90 },
  alarm: { alignItems: 'center', backgroundColor: teal.dangerTint, borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  face: { alignItems: 'center', backgroundColor: teal.brand, borderRadius: 26, height: 52, justifyContent: 'center', width: 52 },
  name: { color: '#111827', fontSize: 18, fontWeight: '700', lineHeight: 24 },
  list: { gap: 0, paddingVertical: 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 8 },
  icon: { alignItems: 'center', backgroundColor: teal.tint, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  forward: { transform: [{ rotate: '-90deg' }] },
})
