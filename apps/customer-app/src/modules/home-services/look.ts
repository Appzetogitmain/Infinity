import { makeLook } from '../../kit/look'
import { icons } from '../../kit/parts'

/** The teal of Home Service, for its parts that look like the other modules. */
export const teal = { brand: '#0F766E', danger: '#EF4444', dangerTint: '#FEF2F2', sub: '#4B5563', tint: '#E6F4EF', white: '#FFFFFF' } as const

export const { Header, TabBar, Words, box, text } = makeLook({
  accent: teal.brand, chip: '#F3F4F6', danger: teal.danger, dangerTint: teal.dangerTint, dark: teal.brand, done: ['#047857', '#ECFDF5'], emptyIcon: icons.house, line: '#E5E7EB', lineLight: '#F3F4F6',
  muted: '#9CA3AF', page: '#FFFFFF', ring: '#BFE3D8', sub: teal.sub, success: '#059669', text: '#111827', tint: teal.tint, white: teal.white,
})
