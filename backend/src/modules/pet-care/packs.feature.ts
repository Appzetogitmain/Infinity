import type { Going } from '@contracts/pet-care/features'
import type { PackDto, PackState } from '@contracts/pet-care/packs'
import type { PetFeature } from './features'
import { listPacks } from './packs.service'

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`
const showDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })

const words: Record<PackState, Pick<Going, 'label' | 'tone'>> = {
  awaiting_payment: { label: 'To pay', tone: 'live' }, active: { label: 'Active', tone: 'live' }, finished: { label: 'Used up', tone: 'done' },
  cancelled: { label: 'Cancelled', tone: 'off' }, expired: { label: 'Ended', tone: 'off' },
}

function goingOf({ id, kind, name, status, pet, provider, left, units, endsOn, duePaise, createdAt }: PackDto): Going {
  const unit = `${kind === 'training' ? 'lesson' : 'day'}${units === 1 ? '' : 's'}`
  const isActive = status === 'active' && endsOn
  return {
    feature: 'packs', id, title: `${name} for ${pet.name}`, ...words[status], at: createdAt,
    line: `${provider.name} · ${isActive ? `${left} of ${units} ${unit} left, until ${showDay(endsOn)}` : `${units} ${unit}`}`,
    isCurrent: status === 'active' || status === 'awaiting_payment',
    ask: duePaise ? `${rupees(duePaise)} to pay` : '',
  }
}

/** The routes, the payment, the earnings and the time limits of packs are wired by hand, because stays use packs too. */
export const packs: PetFeature = {
  id: 'packs',
  going: async (customerId) => (await listPacks(customerId)).slice(0, 100).map(goingOf),
}
