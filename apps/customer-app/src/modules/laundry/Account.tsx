import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { box, Icon, icons, Label, letters, Press, text, v } from './look'
import { useLaundry } from './store'
import type { Route } from './store'

const links: [icon: number, title: string, body: string, page?: Route][] = [
  [icons.heart, 'Saved shops', 'The laundries you like', { name: 'shops', only: 'saved', title: 'Saved shops' }], [icons.pin, 'Addresses', 'Where we collect and bring back'], [icons.person, 'Measurements', 'For tailoring, shared only when you say so', { name: 'measurements' }],
  [icons.receipt, 'Reports and complaints', 'What you told us, and our answers', { name: 'claims' }], [icons.calendar, 'Subscriptions', 'Monthly plans and repeating pickups', { name: 'plans' }],
]

/** Everything of the customer that belongs to Laundry. The profile itself is in the app around it. */
export function AccountPage() {
  const { open, openLocation, user } = useLaundry()
  const { top } = useSafeAreaInsets()
  return (
    <View style={box.page}>
      <ScrollView contentContainerStyle={[box.content, { paddingTop: top + 14 }]}>
        <Label accessibilityRole="header" style={styles.title}>Account</Label>
        <View style={[box.card, box.row, styles.me]}>
          <View style={styles.letter}><Label style={styles.letterText}>{(user.name || 'You').slice(0, 1).toUpperCase()}</Label></View>
          <View style={box.fill}><Label style={text.strong}>{user.name || 'Your account'}</Label><Label style={text.small}>{`+91 ${user.phone}`}</Label></View>
        </View>
        {links.map(([icon, title, body, page]) => (
          <Press accessibilityLabel={title} key={title} onPress={page ? () => open(page) : openLocation} style={[box.card, box.row]}>
            <View style={styles.icon}><Icon size={20} source={icon} tint={v.blue} /></View>
            <View style={box.fill}><Label style={text.strong}>{title}</Label><Label style={text.small}>{body}</Label></View>
            <Icon size={18} source={icons.arrow} tint={v.blue} />
          </Press>
        ))}
      </ScrollView>
    </View>
  )
}
const styles = StyleSheet.create({
  title: { ...letters.page, color: v.text },
  me: { backgroundColor: v.tint, borderColor: v.edge },
  letter: { alignItems: 'center', backgroundColor: v.blue, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
  letterText: { ...letters.page, color: v.white },
  icon: { alignItems: 'center', backgroundColor: v.tint, borderRadius: 14, height: 42, justifyContent: 'center', width: 42 },
})
