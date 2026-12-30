import { useEffect } from 'react'
import { BackHandler, Image, Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Header, Page, icons } from '../../kit/parts'
import { Button, Icon, Label, Text, color, themed } from '../../ui'

/** The Play Store page of the Vendor app. Empty until the app is published there: the button then says so. */
const vendorAppLink = ''

const uses = [
  { icon: icons.bag, title: 'Store your goods', text: 'Rent space, see your stock, and have your orders packed and sent.' },
  { icon: icons.store, title: 'Rent out your warehouse', text: 'Add your space, send quotes and earn from every booking.' },
  { icon: icons.person, title: 'Work in a warehouse', text: 'Receive, pick, pack and send goods with your phone.' },
]

/** Warehousing (M09) runs in the Vendor app. This page tells the customer so. */
export function WarehousingModule({ onClose }: { onClose: () => void }) {
  const { bottom } = useSafeAreaInsets()
  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose()
      return true
    })
    return () => button.remove()
  }, [onClose])

  return (
    <Page>
      <Header onBack={onClose} title="Warehousing" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} style={styles.fill}>
        {/* eslint-disable-next-line @typescript-eslint/no-require-imports -- React Native loads images with require() */}
        <Image accessible={false} resizeMode="cover" source={require('../../images/warehousing.jpg')} style={styles.picture} />
        <View style={styles.intro}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={styles.title}>
            Warehousing is in the Infinity Vendor app
          </Text>
          <Text maxFontSizeMultiplier={1.2} style={styles.body}>
            It is made for businesses, so everything happens there: storage, packing and sending goods.
          </Text>
        </View>
        <View style={styles.card}>
          <Label style={styles.cardTitle}>What you can do there</Label>
          {uses.map(({ icon, title, text }) => (
            <View accessible key={title} style={styles.row}>
              <View style={styles.icon}>
                <Icon size={21} source={icon} tint={color.brand} />
              </View>
              <View style={styles.fill}>
                <Text maxFontSizeMultiplier={1.2} style={styles.strong}>
                  {title}
                </Text>
                <Text maxFontSizeMultiplier={1.2} style={styles.body}>
                  {text}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom + 14 }]}>
        {vendorAppLink ? (
          <Button label="Get the Vendor app" onPress={() => void Linking.openURL(vendorAppLink).catch(() => {})} />
        ) : (
          <View accessible style={styles.soon}>
            <View style={styles.fill}>
              <Label style={styles.strong}>Infinity Vendor</Label>
              <Label style={styles.body}>On Google Play</Label>
            </View>
            <View style={styles.tag}>
              <Label style={styles.tagText}>Coming soon</Label>
            </View>
          </View>
        )}
      </View>
    </Page>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  content: { paddingBottom: 20 },
  picture: { height: 250, width: '100%' },
  intro: { gap: 6, paddingHorizontal: 18, paddingTop: 18 },
  title: { color: color.text, fontSize: 22, fontWeight: '800', lineHeight: 29 },
  body: { color: color.textMuted, fontSize: 13.5, lineHeight: 19 },
  strong: { color: color.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  card: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    gap: 16,
    marginHorizontal: 16,
    marginTop: 18,
    padding: 16,
  },
  cardTitle: { color: color.text, fontSize: 16.5, fontWeight: '800' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  icon: { alignItems: 'center', backgroundColor: color.field, borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  footer: { backgroundColor: color.white, borderColor: color.line, borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 14 },
  soon: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  tag: { backgroundColor: color.field, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 },
  tagText: { color: color.brand, fontSize: 13, fontWeight: '700' },
}))
