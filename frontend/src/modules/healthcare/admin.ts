import { CalendarDays, Hospital, LayoutDashboard, Settings, Stethoscope } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { AppointmentsPage, DashboardPage } from './admin/Appointments'
import { DoctorsPage } from './admin/Doctors'
import { PlacesPage } from './admin/Places'
import { SettingsPage } from './admin/Settings'

/* The menu of the Healthcare admin. Every page reads the module's API. */
export const healthcareAdmin: ModuleAdmin = {
  id: 'healthcare',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Appointments']],
    ['PEOPLE', ['Doctors', 'Clinics and Hospitals']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'appointments', label: 'Appointments', icon: CalendarDays, Content: AppointmentsPage },
    { slug: 'doctors', label: 'Doctors', icon: Stethoscope, Content: DoctorsPage },
    { slug: 'settings', label: 'Settings', icon: Settings, Content: SettingsPage },
  ],
  groups: [
    {
      label: 'Clinics and Hospitals',
      icon: Hospital,
      pages: [
        { slug: 'places', label: 'All Clinics', Content: PlacesPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('healthcare') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('healthcare') },
      ],
    },
  ],
}
