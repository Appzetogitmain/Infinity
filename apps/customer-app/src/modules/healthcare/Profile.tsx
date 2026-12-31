import { ScrollView, StyleSheet, View } from 'react-native'
import { Icon } from '../../ui'
import { Header, Press, Words, box, color, icons, text } from './parts'
import { useHealthcare } from './store'

/** What belongs to this customer in Healthcare. The name and phone are changed in the profile of the app. */
export function ProfilePage() {
  const { back, features, open, user } = useHealthcare()
  const rows = [
    { icon: icons.calendar, note: 'Coming up and before', onPress: () => open({ name: 'appointments' }), title: 'My appointments' },
    // Only when this server offers them.
    ...(features.records ? [{ icon: icons.document, note: 'Encrypted, and shared only when you say so', onPress: () => open({ name: 'records' }), title: 'My medical records' }] : []),
    { icon: icons.pin, note: 'For care at your home', onPress: () => open({ name: 'addresses' }), title: 'My addresses' },
    { icon: icons.hospital, note: 'Of clinics and hospitals nearby', onPress: () => open({ name: 'ambulances' }), title: 'Ambulances' },
  ]
  return (
    <>
      <Header onBack={back} title="Profile" />
      <ScrollView contentContainerStyle={box.content}>
        <View style={[box.card, box.row]}>
          <View style={styles.face}><Icon size={24} source={icons.person} tint={color.white} /></View>
          <View style={box.fill}>
            <Words style={styles.name}>{user.name}</Words>
            <Words>+91 {user.phone}</Words>
          </View>
        </View>
        <View style={[box.card, styles.list]}>
          {rows.map(({ icon, note, onPress, title }) => (
            <Press accessibilityLabel={`${title}. ${note}`} key={title} onPress={onPress} style={styles.row}>
              <View style={styles.icon}><Icon size={18} source={icon} tint={color.brand} /></View>
              <View style={box.fill}>
                <Words style={text.strong}>{title}</Words>
                <Words style={text.small}>{note}</Words>
              </View>
              <View style={styles.forward}><Icon size={16} source={icons.chevron} tint={color.sub} /></View>
            </Press>
          ))}
        </View>
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 26, height: 52, justifyContent: 'center', width: 52 },
  name: { color: color.text, fontSize: 18, fontWeight: '700', lineHeight: 24 },
  list: { gap: 0, paddingVertical: 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 8 },
  icon: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  forward: { transform: [{ rotate: '-90deg' }] },
})
