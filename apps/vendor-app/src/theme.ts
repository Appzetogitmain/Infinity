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

export const fs = { title: 20, amount: 18, section: 16, card: 14, body: 13, secondary: 12, label: 11, meta: 10 } as const

export const shadow = { boxShadow: '0px 4px 12px rgba(12, 36, 84, 0.08)' } as const
