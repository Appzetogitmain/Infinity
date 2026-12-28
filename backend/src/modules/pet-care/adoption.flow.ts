import type { ApplicationState } from '@contracts/pet-care/adoption'

/** The adoption flow of the PRD. It has its own table and not an order, because nothing is paid. */

export type AdoptionActor = 'customer' | 'partner' | 'admin' | 'system'
type Moves = Partial<Record<ApplicationState, readonly AdoptionActor[]>>

/** "system" ends the others when the animal went home or is no longer offered, and an agreement nobody signed. */
const moves: Record<ApplicationState, Moves> = {
  submitted: { screening: ['partner'], withdrawn: ['customer', 'admin'], rejected: ['system'] },
  screening: { meeting: ['partner'], rejected: ['partner', 'system'], withdrawn: ['customer', 'admin'] },
  meeting: { approved: ['partner'], rejected: ['partner', 'system'], withdrawn: ['customer', 'admin'] },
  approved: { adopted: ['partner'], withdrawn: ['customer', 'admin', 'system'], rejected: ['system'] },
  adopted: {},
  rejected: {},
  withdrawn: {},
}
export const canMove = (actor: AdoptionActor, from: ApplicationState, to: ApplicationState) => moves[from][to]?.includes(actor) ?? false
