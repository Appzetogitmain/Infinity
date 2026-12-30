import { Platform } from 'react-native'
import { colors as plain } from '../../theme'
import { makeSkin } from '../../ui'

export { fs } from '../../theme'

/** Beauty looks the same for the salon as for its customers: the green, the warm paper and the gold of the Customer app (`beauty/parts.tsx`). */
export const colors = {
  ...plain,
  bg: '#FBFAF6',
  surfaceLight: '#F3F0E7',
  border: '#E9E3D3',
  line: '#C9DFD0',
  text: '#12152B',
  textSecondary: '#5B6072',
  textMuted: '#9AA0AE',
  primary: '#055B29',
  accent: '#055B29',
  soft: '#E6F4E9',
  deep: '#0B3B25',
  success: '#0B7A3B',
  gold: '#B48A3C',
  goldInk: '#80601F',
  goldOn: '#E3C27A',
  sand: '#F7EEDC',
} as const

/** The serif letters of the phone itself, for every title, as in the Customer app. */
export const serif = { fontFamily: Platform.select({ android: 'serif', default: 'Georgia, serif', ios: 'Georgia' }), fontWeight: '700' } as const

export const shadow = { boxShadow: '0px 6px 18px rgba(11, 59, 37, 0.08)' } as const

export const skin = makeSkin({
  bar: {
    back: colors.surface,
    off: colors.textSecondary,
    on: colors.primary,
    pill: colors.soft,
    style: { borderTopLeftRadius: 24, borderTopRightRadius: 24, boxShadow: '0px -4px 14px rgba(18, 21, 43, 0.08)' },
  },
  colors,
  headerTop: 18,
  heading: serif,
  title: { fontSize: 24 },
})
