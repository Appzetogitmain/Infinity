import { StyleSheet } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import type { Favorite } from '@shared/contracts/food'
import { Icon } from '../../ui'
import { f, icons, Press } from './parts'
import { useFood } from './store'

/**
 * The round heart that saves a restaurant or a dish. Made to lie over a photo.
 * `onWhite` is for a place without a photo behind it.
 */
export function Heart({
  kind,
  id,
  name,
  onWhite = false,
  style,
}: {
  kind: Favorite['kind']
  id: string
  /** The dish or the restaurant, for screen readers. */
  name: string
  onWhite?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { isSaved, toggleSaved } = useFood()
  const on = isSaved(kind, id)
  return (
    <Press
      accessibilityLabel={on ? `Remove ${name} from saved` : `Save ${name}`}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      bounce
      onPress={() => toggleSaved(kind, id)}
      style={[styles.heart, onWhite && styles.onWhite, on && (onWhite ? styles.savedOnWhite : styles.saved), style]}
    >
      <Icon size={16} source={on ? icons.heartFull : icons.heart} tint={on ? f.red : onWhite ? f.sub : f.white} />
    </Press>
  )
}

const styles = StyleSheet.create({
  heart: {
    alignItems: 'center',
    backgroundColor: f.floating,
    borderRadius: 16,
    flexBasis: 'auto',
    flexGrow: 0,
    flexShrink: 0,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  saved: { backgroundColor: f.white, boxShadow: '0px 2px 6px #11182733' },
  onWhite: { backgroundColor: f.chip },
  savedOnWhite: { backgroundColor: f.tint },
})
