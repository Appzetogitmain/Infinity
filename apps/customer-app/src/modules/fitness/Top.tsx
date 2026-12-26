import { StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { lineOf, titleOf, upToBuilding } from '../../places'
import { Icon, Label } from '../../ui'
import { box, icons, Press, v } from './parts'
import { useFitness } from './store'

/** The top of a main page: back, its name over the customer's location, and the notifications. */
export function Top({ title, onBack }: { title: string; onBack: () => void }) {
  const { onLocation, onNotifications, place } = useFitness()
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.top, { paddingTop: top + 8 }]}>
      <Press accessibilityLabel="Back" hitSlop={12} onPress={onBack}>
        <Icon size={26} source={icons.back} tint={v.text} />
      </Press>
      <View style={box.fill}>
        <Label accessibilityRole="header" style={styles.title}>{title}</Label>
        <Press accessibilityLabel="Change your location" hitSlop={8} onPress={onLocation} style={styles.where}>
          <Icon size={15} source={icons.pin} tint={v.teal} />
          <Label adjustsFontSizeToFit={false} style={styles.place}>
            {place ? upToBuilding('label' in place ? titleOf(place) : lineOf(place)) : 'Choose your location'}
          </Label>
          <Icon size={14} source={icons.chevron} tint={v.teal} />
        </Press>
      </View>
      <Press accessibilityLabel="Notifications" hitSlop={10} onPress={onNotifications}>
        <Icon size={26} source={icons.bell} tint={v.text} />
      </Press>
    </View>
  )
}

/** The grey search box with the filter at its end. A dot shows that a filter is in use. */
export function SearchBar({ label, value, onChange, isFiltered, onFilter }: {
  label: string
  value: string
  onChange: (value: string) => void
  isFiltered: boolean
  onFilter: () => void
}) {
  return (
    <View style={styles.search}>
      <Icon size={20} source={icons.search} tint={v.text} />
      <TextInput
        accessibilityLabel={label}
        autoCorrect={false}
        cursorColor={v.teal}
        maxLength={60}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={v.sub}
        returnKeyType="search"
        style={styles.input}
        value={value}
      />
      {value !== '' && (
        <Press accessibilityLabel="Clear search" hitSlop={8} onPress={() => onChange('')}>
          <Icon size={18} source={icons.close} tint={v.sub} />
        </Press>
      )}
      <View style={styles.rule} />
      <Press accessibilityLabel={isFiltered ? 'Filter, in use' : 'Filter'} hitSlop={8} onPress={onFilter}>
        <Icon size={22} source={icons.filter} tint={isFiltered ? v.teal : v.text} />
        {isFiltered && <View style={styles.dot} />}
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingBottom: 10, paddingHorizontal: 16 },
  title: { color: v.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  where: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 5, maxWidth: '100%' },
  place: { color: v.teal, flexShrink: 1, fontSize: 14, fontWeight: '600' },
  search: { alignItems: 'center', backgroundColor: v.field, borderRadius: 16, flexDirection: 'row', gap: 10, height: 50, marginHorizontal: 16, paddingHorizontal: 14 },
  input: { color: v.text, flex: 1, fontSize: 15, height: 50, padding: 0 },
  rule: { backgroundColor: '#C9CDD3', height: 24, width: 1 },
  dot: { backgroundColor: v.teal, borderRadius: 4, height: 8, position: 'absolute', right: -2, top: -2, width: 8 },
})
