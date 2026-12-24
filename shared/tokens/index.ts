/** Design tokens. The only place where colours, spacing and radii are defined. */
export const colors = {
  primary: '#4D14C8',
  primaryPressed: '#3A0F99',
  onPrimary: '#FFFFFF',
  background: '#F6F5FE',
  surface: '#FFFFFF',
  text: '#00002B',
  textMuted: '#535084',
  border: '#E1DBFA',
  danger: '#B42318',
  success: '#157347',
} as const

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const
export const radius = { sm: 8, md: 12 } as const
export const fontSize = { caption: 13, body: 16, title: 22 } as const
