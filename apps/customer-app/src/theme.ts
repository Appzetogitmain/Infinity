/**
 * Main colours the user can choose from: the brand, then those of the cards on the home page. Green
 * is darker than on its card, so that white text on it stays readable. A new theme also needs its
 * own pictures (pictures.ts).
 */
export const themes = {
  Infinity: '#0F766E', // the brand, as on the card More
  Mobility: '#5421E0',
  Food: '#E2336A',
  Grocery: '#0C9E13',
  'Home Service': '#9B26C6',
  Repairs: '#2D46EE',
  Healthcare: '#029481',
  Fitness: '#8839EF',
  'Pet Care': '#E8476E',
  Warehousing: '#464AF0',
  B2B: '#019D88',
  Beauty: '#E13386',
}

export type ThemeName = keyof typeof themes

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** The same shade, as light and as strong, in the hue of `tint`. Keeps the transparency. */
export function recolor(shade: string, tint: string) {
  const from = rgb(tint)
  const low = Math.min(...from)
  const range = Math.max(...from) - low
  const dark = Math.min(...rgb(shade))
  const light = Math.max(...rgb(shade))
  const parts = from.map((part) => Math.round(dark + ((part - low) / range) * (light - dark)))
  return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}${shade.slice(7)}`
}
