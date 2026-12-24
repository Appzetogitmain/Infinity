import { StyleSheet } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import type { Favorite } from '@shared/contracts/grocery'
import { Icon } from '../../ui'
import { Press, g, icons } from './parts'
import { useGrocery } from './store'

/**
 * The round heart that saves a store or a product. Made to lie over a photo.
 * `tone` "white" is a white button, as beside the share button of a store; "chip" is for a place without a photo behind it.
 */
export function Heart({
  kind,
  id,
  name,
  tone = 'photo',
  size = 32,
  style,
}: {
  kind: Favorite['kind']
  id: string
  /** The product or the store, for screen readers. */
  name: string
  tone?: 'photo' | 'white' | 'chip'
  /** How wide and high the button is. */
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  const { isSaved, toggleSaved } = useGrocery()
  const on = isSaved(kind, id)
  const idle = tone === 'photo' ? g.white : tone === 'white' ? g.text : g.sub
  return (
    <Press
      accessibilityLabel={on ? `Remove ${name} from saved` : `Save ${name}`}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      bounce
      // A small heart keeps a finger-sized place to tap.
      hitSlop={size < 32 ? 8 : 4}
      onPress={() => toggleSaved(kind, id)}
      style={[
        styles.heart,
        { borderRadius: size / 2, height: size, width: size },
        tone === 'white' && styles.white,
        tone === 'chip' && (on ? styles.chipSaved : styles.chip),
        tone === 'photo' && on && styles.white,
        style,
      ]}
    >
      <Icon size={Math.round(size / 2.1)} source={on ? icons.heartFull : icons.heart} tint={on ? g.green : idle} />
    </Press>
  )
}

const styles = StyleSheet.create({
  heart: {
    alignItems: 'center',
    backgroundColor: g.floating,
    flexBasis: 'auto',
    flexGrow: 0,
    flexShrink: 0,
    justifyContent: 'center',
  },
  white: { backgroundColor: g.white, boxShadow: '0px 2px 6px #11182733' },
  chip: { backgroundColor: g.chip },
  chipSaved: { backgroundColor: g.tint },
})
