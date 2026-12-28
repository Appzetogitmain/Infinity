import type { WalkState } from '@shared/contracts/pet-care'

export const tripWords: Record<WalkState, { label: string; tone: 'live' | 'done' | 'off' }> = {
  requested: { label: 'Looking for a driver', tone: 'live' },
  assigned: { label: 'Driver found', tone: 'live' },
  pet_received: { label: 'With the driver', tone: 'live' },
  in_progress: { label: 'On the way', tone: 'live' },
  incident: { label: 'Problem reported', tone: 'off' },
  returned: { label: 'Finished', tone: 'done' },
  unfilled: { label: 'No driver was free', tone: 'off' },
  cancelled: { label: 'Cancelled', tone: 'off' },
}
export const tripSteps = ['Asked', 'Driver found', 'Crate checked', 'On the way', 'Handed over'] as const
export const sizeWords = { giant: 'Giant', large: 'Large', medium: 'Medium', small: 'Small' } as const
export const eventWords = { stop: 'Stopped', water: 'Water break' } as const
export const waitWords = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? '1 hour' : `${minutes / 60} hours`)
/** "28 minutes", "1 h 35 min" */
export const driveWords = (minutes: number) => (minutes < 60 ? waitWords(minutes) : [`${Math.floor(minutes / 60)} h`, minutes % 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' '))
