import { View } from 'react-native'
import { box, Button, Chip, Label, Sheet, text, TextLink } from './look'
import { styles } from './parts'

export type Sort = 'near' | 'rating' | 'price'
export type Filter = { sort: Sort; only: readonly string[] }
export const noFilter: Filter = { only: [], sort: 'near' }
export const sorts = [['near', 'Nearest'], ['rating', 'Best rated'], ['price', 'Lowest price']] as const
export const filters = [['open', 'Open now'], ['express', 'Express'], ['fast', 'Ready in a day'], ['free', 'Free pickup'], ['plans', 'Plans'], ['eco', 'Eco-friendly'], ['saved', 'Saved']] as const
export const toggled = (only: readonly string[], id: string) => (only.includes(id) ? only.filter((one) => one !== id) : [...only, id])

export function FilterSheet({ filter, onChange, onClose }: { filter: Filter; onChange: (filter: Filter) => void; onClose: () => void }) {
  return (
    <Sheet footer={<Button label="Show shops" onPress={onClose} />} onClose={onClose} title="Filter and sort">
      <Label style={text.strong}>Sort by</Label>
      <View style={styles.tags}>{sorts.map(([id, label]) => <Chip key={id} label={label} on={filter.sort === id} onPress={() => onChange({ ...filter, sort: id })} />)}</View>
      <Label style={text.strong}>Only shops with</Label>
      <View style={styles.tags}>{filters.map(([id, label]) => <Chip key={id} label={label} on={filter.only.includes(id)} onPress={() => onChange({ ...filter, only: toggled(filter.only, id) })} />)}</View>
      <View style={box.row}><TextLink label="Clear all" onPress={() => onChange(noFilter)} /></View>
    </Sheet>
  )
}
