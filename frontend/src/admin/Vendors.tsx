import { useCallback, useState } from 'react'
import { z } from 'zod'
import modules from '@shared/contracts/modules.json'
import { supportTicketSchema } from '@shared/contracts/support'
import { useLoad } from '../shell/useLoad'
import { moduleNames } from './menu'
import { SupportTickets } from './support'
import { api } from './support/parts'
import { AdminPage } from './ui'

/** Food, Grocery, Fitness and Pet Care have their own approval pages, and drivers register in the Driver app. */
const businesses = modules
  .map(({ id }) => id)
  .filter((id) => !['mobility', 'food', 'grocery', 'fitness', 'pet-care'].includes(id))
const listSchema = z.array(supportTicketSchema)

/** Older registrations of the businesses without a module yet, and messages from the contact form. New sign-ups are on Partner Applications. */
export function Vendors() {
  const [module, setModule] = useState(businesses[0]!)
  const fetchOpen = useCallback(() => api('/tickets?kind=enquiry&status=open&limit=200', listSchema), [])
  const { data: open } = useLoad(fetchOpen)

  return (
    <AdminPage eyebrow="Global" title="Vendors">
      <p className="text-sm text-neutral-500">
        New partner sign-ups are reviewed on Partner Applications. This page keeps the older registrations of businesses and
        messages from the contact form. Open one to answer: the partner reads it in the Vendor app.
        Restaurants, Grocery sellers, gyms and Pet Care partners are also approved on their own pages.
      </p>
      <div role="group" aria-label="Business" className="flex flex-wrap gap-2">
        {businesses.map((id) => {
          const waiting = open?.filter((ticket) => ticket.module === id).length ?? 0
          return (
            <button
              key={id}
              type="button"
              aria-pressed={id === module}
              onClick={() => setModule(id)}
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${id === module ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'}`}
            >
              {moduleNames[id] ?? id}
              {waiting > 0 && <span className="ml-2 rounded-full bg-red-600 px-1.5 py-0.5 text-xs text-white">{waiting}</span>}
            </button>
          )
        })}
      </div>
      <SupportTickets key={module} module={module} kind="enquiry" title={`${moduleNames[module] ?? module} registrations`} />
    </AdminPage>
  )
}
