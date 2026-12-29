import { useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { FREE_CANCEL_HOURS } from '@shared/contracts/fitness'
import { BeautyCancellation } from '../../modules/beauty/admin'
import { FoodCancellation } from '../../modules/food/admin'
import { RideCancellation } from '../../modules/mobility/admin'
import { PetCareCancellation } from '../../modules/pet-care/admin'
import { CancelCard } from '../cancelCard'
import { lookOf } from '../ModuleSwitcher'

/** A rule that is fixed in the app. It is shown, so that the page answers for every service. */
const fixed = (title: string, rules: string[]) => (
  <CancelCard title={title} note="Fixed rule. It cannot be changed here.">
    <ul className="divide-y divide-slate-100 text-sm text-slate-700">
      {rules.map((rule) => (
        <li key={rule} className="px-5 py-3">
          {rule}
        </li>
      ))}
    </ul>
  </CancelCard>
)

const services: { id: string; partner: string; service: string; rules: ReactNode }[] = [
  { id: 'food', partner: 'Restaurants', service: 'Food', rules: <FoodCancellation /> },
  { id: 'grocery', partner: 'Sellers', service: 'Grocery', rules: fixed('Grocery', ['Free until the store starts packing.', 'After that the customer cannot cancel.']) },
  { id: 'mobility', partner: 'Captains', service: 'Rides & Parcels', rules: <RideCancellation /> },
  { id: 'beauty', partner: 'Salons', service: 'Beauty & Spa', rules: <BeautyCancellation /> },
  { id: 'pet-care', partner: 'Pet partners', service: 'Pet Care', rules: <PetCareCancellation /> },
  {
    id: 'home-services',
    partner: 'Professionals',
    service: 'Home Services',
    rules: fixed('Home Services', ['Free until the work starts, also when the professional is on the way.', 'Money that was paid goes to the wallet.']),
  },
  {
    id: 'fitness',
    partner: 'Gyms',
    service: 'Fitness',
    rules: fixed('Fitness', [
      `All money back until ${FREE_CANCEL_HOURS} hours before the start. Later, nothing is given back.`,
      'When the trainer is changed, all money back until the start.',
    ]),
  },
]

export function CancellationRulesPage() {
  const [openId, setOpenId] = useState('food')
  const open = services.find(({ id }) => id === openId) ?? services[0]!
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <p className="text-sm text-slate-500">When a customer can cancel, and what is kept. Choose a partner to see its rules.</p>
      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Partners" className="space-y-1 rounded-xl border border-slate-200 bg-white p-2">
          {services.map(({ id, partner, service }) => {
            const { icon: Icon, box } = lookOf(id)
            const isOpen = id === open.id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isOpen}
                onClick={() => setOpenId(id)}
                className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${isOpen ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
              >
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg border ${box}`}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{partner}</span>
                  <span className="block truncate text-xs text-slate-500">{service}</span>
                </span>
                {isOpen && <ChevronRight className="size-4 shrink-0 text-slate-400" />}
              </button>
            )
          })}
        </nav>
        <div key={open.id}>{open.rules}</div>
      </div>
    </div>
  )
}
