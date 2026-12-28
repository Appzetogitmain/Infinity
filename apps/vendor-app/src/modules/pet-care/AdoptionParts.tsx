import { sizeNames, speciesNames } from '@shared/contracts/pet-care'
import type { AdoptionAnimal, ApplicationDto, ApplicationState, OwnedListingDto, YesNo } from '@shared/contracts/pet-care/adoption'
import type { z } from 'zod'
import { today } from './model'

/* The words that the pages of a shelter have in common. */

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'
export const applicationWords: Record<ApplicationState, [string, Tone]> = {
  submitted: ['New', 'warning'], screening: ['You check it', 'info'], meeting: ['Meeting', 'info'], approved: ['Approved', 'success'], adopted: ['Adopted', 'success'], rejected: ['Rejected', 'neutral'], withdrawn: ['Withdrawn', 'neutral'],
}
export const honestWords: Record<YesNo, string> = { yes: 'Yes', no: 'No', unknown: 'Not known' }

/** What the shelter should see first about a listing. */
export function listingState({ status, isHidden, hasApproved, isReserved, next }: OwnedListingDto): [string, Tone] {
  if (status === 'removed') return ['Taken away', 'danger']
  if (status === 'adopted') return ['Adopted', 'success']
  if (isHidden) return ['Hidden', 'danger']
  if (status === 'closed') return ['Closed', 'neutral']
  if (status === 'open') return hasApproved ? ['Someone is approved', 'success'] : isReserved ? ['Reserved', 'info'] : ['Customers see it', 'success']
  return next?.state === 'review' ? ['Our team looks at it', 'info'] : next?.state === 'refused' ? ['Please correct it', 'warning'] : ['Not sent yet', 'warning']
}

const ageOf = (birthMonth: string) => {
  const [year = 0, month = 0] = birthMonth.split('-').map(Number)
  const [nowYear = 0, nowMonth = 0] = today().split('-').map(Number)
  const months = Math.max(0, (nowYear - year) * 12 + nowMonth - month)
  const count = months < 24 ? months : Math.floor(months / 12)
  return `about ${count} ${months < 24 ? 'month' : 'year'}${count === 1 ? '' : 's'}`
}
/** "Dog · Indie · Male · about 2 years · Medium" */
export const animalLine = ({ species, breed, sex, birthMonth, size }: Pick<AdoptionAnimal, 'species' | 'breed' | 'sex' | 'birthMonth' | 'size'>) =>
  [speciesNames[species], breed, sex === 'unknown' ? '' : sex === 'male' ? 'Male' : 'Female', ageOf(birthMonth), sizeNames[size]].filter(Boolean).join(' · ')

/** "Flat, rented (animals allowed), no garden, 3 people" */
export const homeLine = ({ type, owned, landlordAllows, hasGarden, people }: NonNullable<ApplicationDto['home']>) =>
  [type === 'flat' ? 'Flat' : 'House', owned === 'own' ? 'their own' : `rented (animals ${landlordAllows ? 'allowed' : 'not allowed'})`, hasGarden ? 'with a garden' : 'no garden', people === 1 ? '1 person' : `${people} people`].join(', ')

/** The first problem of each field, by the same check as on the server. */
export function wrongIn(schema: z.ZodType, body: object): Record<string, string> {
  const checked = schema.safeParse(body)
  return checked.success ? {} : Object.fromEntries([...checked.error.issues].reverse().map(({ path, message }) => [String(path[0] ?? 'all'), message]))
}
