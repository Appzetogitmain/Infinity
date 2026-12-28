import { Image, StyleSheet, View } from 'react-native'
import { Words, k, shade } from './parts'
import { pictures } from './pictures'

/** The photo at the top of a service, with one line about it. */
export function Cover({ picture, title, about }: { picture: keyof typeof pictures; title: string; about: string }) {
  return (
    <View style={styles.cover}>
      <Image accessible={false} source={pictures[picture]} style={styles.picture} />
      <View style={[styles.words, shade('linear-gradient(180deg, #00000000 10%, #000000CC 100%)')]}>
        <Words style={styles.title}>{title}</Words>
        <Words style={styles.about}>{about}</Words>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  about: { color: '#FFFFFFE6', lineHeight: 18 },
  cover: { backgroundColor: k.tint, borderRadius: 22, height: 168, overflow: 'hidden' },
  picture: { height: '100%', position: 'absolute', width: '100%' },
  title: { color: k.white, fontSize: 19, fontWeight: '800', lineHeight: 24 },
  words: { flex: 1, gap: 2, justifyContent: 'flex-end', padding: 16 },
})
