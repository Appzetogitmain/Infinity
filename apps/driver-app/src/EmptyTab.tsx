import { StyleSheet, Text, View } from 'react-native'
import { icons } from './modules/mobility/icons'
import { Appear, Header, Icon, Label, color } from './ui'

const tabs = {
  trips: {
    art: icons.route,
    heading: 'No trips yet',
    subtitle: 'Every ride you complete',
    text: 'Go online and take your first ride. Its route, time and fare will be saved here.',
    title: 'Trips',
  },
}

/** A tab that has nothing to show yet. */
export function EmptyTab({ tab }: { tab: keyof typeof tabs }) {
  const { art, heading, subtitle, text, title } = tabs[tab]
  return (
    <View style={styles.page}>
      <Header subtitle={subtitle} title={title} />
      <View style={styles.center}>
        <Appear>
          <View style={styles.disc}>
            <Icon size={58} source={art} tint={color.amber} />
          </View>
        </Appear>
        <Appear delay={90}>
          <Label style={styles.heading}>{heading}</Label>
          <Text style={styles.text}>{text}</Text>
        </Appear>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: color.page, flex: 1 },
  center: { alignItems: 'center', flex: 1, gap: 22, justifyContent: 'center', padding: 32 },
  disc: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 80,
    boxShadow: '0px 14px 34px #3D300026',
    height: 160,
    justifyContent: 'center',
    width: 160,
  },
  heading: { color: color.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  text: {
    color: color.textMuted,
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 7,
    maxWidth: 290,
    textAlign: 'center',
  },
})
