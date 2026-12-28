import { needsRegistration, type Work } from '@contracts/pet-care'
import { documentNames, requiredDocuments, type DocumentKind, type ProviderInput } from '@contracts/pet-care/partner'

type Registered = Pick<ProviderInput, 'works' | 'registrationUntil'>

/** The registration of a vet, or the licence of an insurer, is valid up to and including its last day. Others have none that could end. */
export const isExpired = ({ works, registrationUntil }: Registered, today: string) =>
  needsRegistration(works) && (registrationUntil === null || registrationUntil < today)

/** Why this one cannot be approved yet, for the admin. '' when it can be. */
export function approvalProblem(provider: Registered, sent: readonly string[], today: string) {
  const missing = requiredDocuments(provider.works).filter((kind) => !sent.includes(kind))
  if (missing.length) return `The partner still has to send: ${missing.map((kind) => documentNames[kind].toLowerCase()).join(' and ')}.`
  return isExpired(provider, today) ? 'The registration has ended.' : ''
}

type Checked = Pick<ProviderInput, 'works' | 'vetName' | 'registrationNumber' | 'registrationUntil'>
const checked = ({ works, vetName, registrationNumber, registrationUntil }: Checked) =>
  [[...works].sort().join(), vetName, registrationNumber, registrationUntil].join('|')
/** True when something changed that an admin compared with the papers. An approved partner then waits again. */
export const needsNewApproval = (before: Checked, after: Checked) => checked(before) !== checked(after)

export const isRequired = (works: string[], kind: DocumentKind) => requiredDocuments(works as Work[]).includes(kind)
