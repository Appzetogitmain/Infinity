import { CalendarDays, LayoutDashboard, Scissors, Settings } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { SalonRequestsPage, SalonsPage } from './admin/Salons'
import { SettingsPage } from './admin/Settings'
import { DashboardPage, VisitsPage } from './admin/Visits'

/* The menu of the Beauty admin. Every page reads the module's API. */
export const beautyAdmin: ModuleAdmin = {
  id: 'beauty',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Visits']],
    ['PEOPLE', ['Salons']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'visits', label: 'Visits', icon: CalendarDays, Content: VisitsPage },
    { slug: 'settings', label: 'Settings', icon: Settings, Content: SettingsPage },
  ],
  groups: [
    {
      label: 'Salons',
      icon: Scissors,
      pages: [
        { slug: 'salons', label: 'All Salons', Content: SalonsPage },
        { slug: 'salons/requests', label: 'New Join Requests', Content: SalonRequestsPage },
      ],
    },
  ],
}
