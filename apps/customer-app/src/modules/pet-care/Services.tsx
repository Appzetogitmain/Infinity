import { useState } from 'react'
import { Image, ScrollView, StatusBar, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon } from '../../ui'
import { Notice, Press, icons, k } from './parts'
import { design } from './pictures'

export type ServiceId =
  | 'grooming' | 'boarding' | 'sitting' | 'walking' | 'food' | 'adoption' | 'vaccination' | 'vet' | 'training' | 'daycare'
  | 'transport' | 'photography' | 'packs' | 'insurance' | 'livestock' | 'emergency'
export type Service = { id: ServiceId; onPress: () => void }
type Group = 'Care' | 'Health' | 'Boarding' | 'Lifestyle'
const groups: Group[] = ['Care', 'Health', 'Boarding', 'Lifestyle']

/** `high`: the height of the picture, for a width of 233. `atHome`: it comes to the door. `words`: also found with these. */
const cards: { id: ServiceId; title: string; about: string; group: Group; picture: number; high: number; atHome?: true; words: string }[] = [
  { about: 'Keep them fresh\n& clean', atHome: true, group: 'Care', high: 111, id: 'grooming', picture: design.grooming, title: 'Pet Grooming', words: 'bath haircut nails groomer' },
  { about: 'Safe & comfortable\nstay', group: 'Boarding', high: 112, id: 'boarding', picture: design.boarding, title: 'Pet Boarding', words: 'hostel hotel nights travel' },
  { about: 'Caring companionship\nat home', atHome: true, group: 'Care', high: 108, id: 'sitting', picture: design.sitting, title: 'Pet Sitting', words: 'sitter visit feeding' },
  { about: 'Healthy walks,\nhappy pets', atHome: true, group: 'Care', high: 108, id: 'walking', picture: design.walking, title: 'Dog Walking', words: 'walker exercise' },
  { about: 'Premium pet food\nat your doorstep', atHome: true, group: 'Lifestyle', high: 102, id: 'food', picture: design.food, title: 'Pet Food Delivery', words: 'shop products toys accessories treats bed collar litter medicine' },
  { about: 'Give a forever home', group: 'Lifestyle', high: 102, id: 'adoption', picture: design.adoption, title: 'Pet Adoption', words: 'adopt shelter puppy kitten' },
  { about: 'Stay protected,\nstay healthy', atHome: true, group: 'Health', high: 97, id: 'vaccination', picture: design.vaccination, title: 'Pet Vaccination', words: 'vaccine injection rabies' },
  { about: 'Expert care by\nregistered vets', atHome: true, group: 'Health', high: 97, id: 'vet', picture: design.vet, title: 'Veterinary\nAppointments', words: 'doctor clinic check-up treatment' },
  { about: 'Build better habits', atHome: true, group: 'Care', high: 74, id: 'training', picture: design.training, title: 'Pet Training', words: 'trainer lessons behaviour' },
  { about: 'Play, learn & grow', group: 'Boarding', high: 74, id: 'daycare', picture: design.daycare, title: 'Pet Daycare', words: 'day creche' },
  { about: 'A safe ride,\nlive on the map', atHome: true, group: 'Lifestyle', high: 97, id: 'transport', picture: design.transport, title: 'Pet Transport', words: 'taxi travel car trip' },
  { about: 'Pictures you keep', atHome: true, group: 'Lifestyle', high: 97, id: 'photography', picture: design.photography, title: 'Photo Session', words: 'photographer studio' },
  { about: 'More days\ntogether', group: 'Boarding', high: 97, id: 'packs', picture: design.packs, title: 'Daycare Packs', words: 'prepaid days' },
  { about: 'Be ready for\nbad days', group: 'Health', high: 97, id: 'insurance', picture: design.insurance, title: 'Pet Insurance', words: 'policy cover' },
  { about: 'A vet visits\nyour herd', atHome: true, group: 'Health', high: 97, id: 'livestock', picture: design.livestock, title: 'Farm Animals', words: 'cow buffalo goat sheep poultry livestock' },
  { about: 'Call a clinic now', group: 'Health', high: 97, id: 'emergency', picture: design.emergency, title: 'Emergency', words: 'urgent accident help' },
]

/** Every service, with a search and groups. */
export function Services({ services, isInFront, isSearching }: {
  services: Service[]
  /** False while another page is over this one. */
  isInFront: boolean
  /** Opened from the search box of the first page. */
  isSearching: boolean
}) {
  const { width } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const [typed, setTyped] = useState('')
  const [group, setGroup] = useState<Group>()
  const [atHome, setAtHome] = useState(false)
  const search = typed.trim().toLowerCase()
  const found = cards.filter((one) => (!group || one.group === group) && (!atHome || one.atHome) && `${one.title} ${one.about} ${one.words}`.replaceAll('\n', ' ').toLowerCase().includes(search))
  const goTo = (id: ServiceId) => services.find((one) => one.id === id)?.onPress()
  const high = (width * 190) / 500
  const inner = width - SIDE * 2
  const card = Math.floor((inner - GAP) / 2)
  const clear = () => {
    setTyped('')
    setGroup(undefined)
    setAtHome(false)
  }
  return (
    <View style={styles.page}>
      {isInFront && <StatusBar barStyle="light-content" />}
      <View style={{ height: high }}>
        <Image accessible={false} source={design.services} style={styles.cover} />
        <View style={[styles.top, { top: Math.max(top + 2, high * 0.41) }]}>
          <Text accessibilityRole="header" style={styles.title}>Our Services</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.about}>Comprehensive care for your furry friends ❤️</Text>
        </View>
      </View>
      <View style={styles.search}>
        <Icon size={20} source={icons.search} tint={k.text} />
        <TextInput accessibilityLabel="Search services" autoCorrect={false} autoFocus={isSearching} cursorColor={k.accent} onChangeText={setTyped} placeholder="Search services..." placeholderTextColor={k.sub} returnKeyType="search" style={styles.input} value={typed} />
      </View>
      <View style={styles.chips}>
        <ScrollView contentContainerStyle={styles.chipRow} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
          {[undefined, ...groups].map((one) => (
            <Press accessibilityLabel={one ?? 'All'} accessibilityState={{ selected: one === group }} key={one ?? 'All'} onPress={() => setGroup(one)} style={[styles.chip, one === group && styles.chipOn]}>
              <Text style={[styles.chipText, one === group && styles.chipTextOn]}>{one ?? 'All'}</Text>
            </Press>
          ))}
        </ScrollView>
        <Press accessibilityLabel="Only what comes to my home" accessibilityState={{ selected: atHome }} onPress={() => setAtHome(!atHome)} style={[styles.chip, styles.filter, atHome && styles.chipOn]}>
          <Icon size={18} source={icons.sliders} tint={atHome ? k.white : k.text} />
        </Press>
      </View>
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {atHome && <Text style={styles.note}>Only what can come to your home</Text>}
        {found.map(({ id, title, about, picture, high: tall }) => (
          <Press accessibilityLabel={`${title}. ${about}`.replaceAll('\n', ' ')} key={id} onPress={() => goTo(id)} style={[styles.card, { height: Math.round((card * tall) / 233), width: card }]}>
            <Image accessible={false} source={picture} style={styles.cover} />
            <View style={styles.cardWords}>
              <Text style={styles.cardTitle}>{title}</Text>
              <Text style={styles.cardText}>{about}</Text>
            </View>
          </Press>
        ))}
        {found.length === 0 && <View style={styles.none}><Notice action={{ label: 'See all services', onPress: clear }} body="Try another word, or look at everything." icon={icons.search} title="Nothing found" /></View>}
        {!search && !atHome && (!group || group === 'Health') && (
          <Press accessibilityLabel="Animal healthcare. Complete healthcare for your pets" onPress={() => goTo('vet')} style={[styles.health, { height: Math.round((inner * 65) / 478), width: inner }]}>
            <Image accessible={false} source={design.health} style={styles.cover} />
            <View style={styles.healthWords}>
              <Text style={styles.healthTitle}>Animal Healthcare</Text>
              <Text style={styles.healthText}>Complete healthcare for your pets</Text>
            </View>
          </Press>
        )}
      </ScrollView>
    </View>
  )
}

/** The space at the sides, and between two cards. */
const SIDE = 16
const GAP = 10

const styles = StyleSheet.create({
  page: { backgroundColor: k.page, flex: 1 },
  cover: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  top: { left: 20, position: 'absolute', width: '61%' },
  title: { color: k.white, fontSize: 22, fontWeight: '800', lineHeight: 28 },
  about: { color: k.white, fontSize: 11.5, lineHeight: 16 },
  search: { alignItems: 'center', backgroundColor: k.chip, borderRadius: 18, flexDirection: 'row', gap: 11, height: 40, marginHorizontal: 16, paddingHorizontal: 15 },
  input: { color: k.text, flex: 1, fontSize: 14, height: 40, padding: 0 },
  chips: { alignItems: 'center', flexDirection: 'row', gap: 6, marginVertical: 11, paddingHorizontal: 16 },
  chipRow: { gap: 5 },
  chip: { backgroundColor: k.chip, borderRadius: 15, height: 30, justifyContent: 'center', paddingHorizontal: 10.5 },
  chipOn: { backgroundColor: k.accent },
  chipText: { color: k.text, fontSize: 11.5, fontWeight: '600' },
  chipTextOn: { color: k.white },
  filter: { alignItems: 'center', paddingHorizontal: 9 },
  list: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingBottom: 20, paddingHorizontal: SIDE, rowGap: 9 },
  note: { color: k.sub, fontSize: 12, width: '100%' },
  card: { borderRadius: 16, overflow: 'hidden' },
  cardWords: { flex: 1, justifyContent: 'center', paddingLeft: 11 },
  cardTitle: { color: k.text, fontSize: 12.5, fontWeight: '700', lineHeight: 16 },
  cardText: { color: k.text, fontSize: 9.5, lineHeight: 13, marginTop: 3 },
  none: { width: '100%' },
  health: { borderRadius: 16, overflow: 'hidden' },
  healthWords: { flex: 1, justifyContent: 'center', paddingLeft: '12%' },
  healthTitle: { color: k.white, fontSize: 13, fontWeight: '700', lineHeight: 17 },
  healthText: { color: k.white, fontSize: 10, lineHeight: 13 },
})
