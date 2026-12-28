import type { PetDto } from '@contracts/pet-care'

/**
 * The vaccination that ends first. A vaccine that was given again counts from the last time,
 * so an old dose never says "overdue" after the new one was written down.
 */
export function nextVaccination(given: { title: string; validUntil: string | null }[], today: string): PetDto['nextVaccination'] {
  const newest = new Map<string, { name: string; validUntil: string }>()
  for (const { title, validUntil } of given) {
    const vaccine = title.trim().toLowerCase()
    if (validUntil && validUntil > (newest.get(vaccine)?.validUntil ?? '')) newest.set(vaccine, { name: title, validUntil })
  }
  const [first] = [...newest.values()].sort((a, b) => a.validUntil.localeCompare(b.validUntil))
  return first ? { ...first, isOverdue: first.validUntil < today } : null
}
