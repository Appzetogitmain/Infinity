/** Design tokens. The only place where colours, spacing and radii are defined. */
export const colors = {
  primary: '#0F766E',
  primaryPressed: '#115E59',
  onPrimary: '#FFFFFF',
  background: '#F6F8F9',
  surface: '#FFFFFF',
  text: '#122B40',
  textMuted: '#52616E',
  border: '#D5DCE1',
  danger: '#B42318',
  success: '#157347',
} as const

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const
export const radius = { sm: 8, md: 12 } as const
export const fontSize = { caption: 13, body: 16, title: 22 } as const
