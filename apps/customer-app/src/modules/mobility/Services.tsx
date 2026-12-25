import { Image, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Label, color, themed, tone } from '../../ui'
import { Header, Notice, Words, box, icons } from './parts'
import { serviceArt, useServices } from './shortcuts'
import { useTaxi } from './store'

/** Every service, two next to each other. */
export function Services() {
  const { back } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const { shown, openService } = useServices()
  return (
    <>
      <Header onBack={back} title="All services" />
      {shown.length === 0 ? (
        <Notice body="Please check again in a little while." icon={icons.car} title="No services right now" />
      ) : (
        <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
          <Words>Choose how you want to travel</Words>
          <View style={styles.grid}>
            {shown.map(({ key, title, text }) => (
              <Pressable
                accessibilityLabel={`${title}. ${text} Book now`}
                accessibilityRole="button"
                key={key}
                onPress={() => openService(key)}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              >
                <View style={styles.art}>
                  <View style={styles.disc} />
                  <Image resizeMode="contain" source={serviceArt[key].big} style={styles.picture} />
                </View>
                <Label style={styles.title}>{title}</Label>
                <Words style={styles.text}>{text}</Words>
                <View style={styles.button}>
                  <Label style={styles.buttonText}>Book now</Label>
                </View>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    borderColor: color.line,
    borderRadius: 22,
    borderWidth: 1,
    experimental_backgroundImage: `linear-gradient(135deg, ${tone('#EFFAF6')} 0%, ${tone('#CDEBE1')} 100%)`,
    flexBasis: '46%',
    flexGrow: 1,
    padding: 14,
  },
  art: { alignItems: 'center', height: 96, justifyContent: 'center', marginBottom: 10 },
  disc: { backgroundColor: '#FFFFFF8C', borderRadius: 46, height: 92, position: 'absolute', width: 92 },
  picture: { height: 88, width: '100%' },
  title: { color: color.text, fontSize: 17, fontWeight: '800' },
  text: { flex: 1, fontSize: 12.5, lineHeight: 17, marginTop: 4 },
  button: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 19, height: 38, justifyContent: 'center', marginTop: 12 },
  buttonText: { color: color.white, fontSize: 13.5, fontWeight: '700' },
}))
