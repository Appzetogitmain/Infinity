import { ScrollView, StyleSheet, View } from 'react-native'
import { Header, Icon, Press, Words, box, color, icons, text } from './parts'
import { useBeauty } from './store'

/** What belongs to this customer in Beauty. The name and phone are changed in the profile of the app. */
export function ProfilePage() {
  const { back, open, reset, user } = useBeauty()
  const rows = [
    [icons.calendar, 'My bookings', 'Coming up and before', () => reset({ name: 'visits' })],
    [icons.bag, 'Packages, products and courses', 'What you bought from salons', () => open({ name: 'purchases' })],
    [icons.heart, 'My wishlist', 'Salons you saved', () => open({ name: 'saved' })],
    [icons.pin, 'My addresses', 'For visits at your home', () => open({ name: 'addresses' })],
  ] as const
  return (
    <>
      <Header onBack={back} title="Profile" />
      <ScrollView contentContainerStyle={box.content}>
        <View style={[box.card, box.row]}>
          <View style={styles.face}><Icon size={24} source={icons.person} tint={color.white} /></View>
          <View style={box.fill}>
            <Words style={text.title}>{user.name}</Words>
            <Words>+91 {user.phone}</Words>
          </View>
        </View>
        <View style={[box.card, styles.list]}>
          {rows.map(([icon, title, note, onPress]) => (
            <Press key={title} onPress={onPress} style={styles.row}>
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
  list: { gap: 0, paddingVertical: 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 8 },
  icon: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  forward: { transform: [{ rotate: '-90deg' }] },
})
