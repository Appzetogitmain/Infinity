/**
 * The look of the vendor app, a business blue: navy bars, white pages and one blue for buttons, the chosen
 * tab, links and switches. Other colours show what something means.
 */
export const colors = {
  bg: '#F5F7FB',
  surface: '#FFFFFF',
  surfaceLight: '#EEF2F8',
  border: '#E1E7F0',
  line: 'rgba(29, 78, 216, 0.22)',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  /** Filled buttons. */
  primary: '#1D4ED8',
  /** Icons, links, bars, switches and the chosen tab. */
  accent: '#1D4ED8',
  soft: 'rgba(29, 78, 216, 0.08)',
  deep: '#0C2454',
  white: '#FFFFFF',
  success: '#059669',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  info: '#1D4ED8',
  infoSoft: '#DBEAFE',
  /** A break, a waiting order and rating stars. */
  amber: '#F59E0B',
} as const

export const headerColors = ['#0C2454', '#163C82'] as const

/** The card of today's sales: a light wash of blue, violet and pink, with stronger shades of them on it. */
export const heroTone = {
  wash: ['#E8F1FF', '#F0EBFF', '#FFEDF4'],
  edge: '#DFDDFB',
  mark: ['#3B82F6', '#7C3AED'],
  ring: ['#3B82F6', '#8B5CF6', '#EC4899'],
  ink: '#312E81',
} as const

/** The four figures of the dashboard: a light card that shades from `from` to `to`, and a strong `ink` of the same colour on it. */
export const statTones = {
  blue: { from: '#F5F9FF', to: '#E3EEFF', edge: '#D3E3FD', ink: '#1D4ED8' },
  green: { from: '#F3FCF8', to: '#DDF6EA', edge: '#C6EEDC', ink: '#047857' },
  orange: { from: '#FFFAF3', to: '#FFEDD8', edge: '#FCE0BF', ink: '#C2410C' },
  violet: { from: '#FAF8FF', to: '#EDE7FE', edge: '#E0D7FC', ink: '#6D28D9' },
} as const

export const fs = { title: 20, amount: 18, section: 16, card: 14, body: 13, secondary: 12, label: 11, meta: 10 } as const

export const shadow = { boxShadow: '0px 4px 12px rgba(12, 36, 84, 0.08)' } as const
