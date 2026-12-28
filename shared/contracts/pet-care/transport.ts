import { z } from 'zod'
import type { SettingField } from './features'

/** Contracts for pet transport (M08-F12). Money is whole paise. */

export const transportSettings = z.object({
  /** 0 for the first two: transport is not offered. */
  basePaise: z.number().int().min(0).max(10_000_000).default(0),
  perKmPaise: z.number().int().min(0).max(1_000_000).default(0),
  /** When our partner brings a crate. */
  cratePaise: z.number().int().min(0).max(1_000_000).default(0),
  /** For each full 15 minutes after the free time at the pickup or the drop. */
  waitPaise: z.number().int().min(0).max(1_000_000).default(0),
  freeWaitMinutes: z.number().int().min(0).max(120).default(15),
  /** Kept when the owner cancels late. */
  cancelFeePaise: z.number().int().min(0).max(1_000_000).default(0),
  searchMinutes: z.number().int().min(1).max(1440).default(15),
  maxKm: z.number().int().min(1).max(3000).default(300),
  /** A water break is due after this long on the way. */
  breakMinutes: z.number().int().min(30).max(600).default(120),
})
export const transportSettingFields: SettingField<keyof z.infer<typeof transportSettings>>[] = [
  { key: 'basePaise', label: 'Start of a trip (₹)', kind: 'rupees', note: 'With 0 here and for each km, transport is not offered.' },
  { key: 'perKmPaise', label: 'Each km (₹)', kind: 'rupees' },
  { key: 'cratePaise', label: 'Crate from the driver (₹)', kind: 'rupees' },
  { key: 'waitPaise', label: 'Waiting, each 15 minutes (₹)', kind: 'rupees' },
  { key: 'freeWaitMinutes', label: 'Free waiting (minutes)', kind: 'count', max: 120 },
  { key: 'cancelFeePaise', label: 'Kept when cancelled late (₹)', kind: 'rupees' },
  { key: 'searchMinutes', label: 'Look for a driver (minutes)', kind: 'count', min: 1, max: 1440 },
  { key: 'maxKm', label: 'Longest trip (km)', kind: 'count', min: 1, max: 3000 },
  { key: 'breakMinutes', label: 'Water break after (minutes)', kind: 'count', min: 30, max: 600 },
]
