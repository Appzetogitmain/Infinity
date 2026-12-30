import { Ambulance, CalendarDays, HeartPulse, Hospital, Image, LayoutDashboard, Settings, Smartphone, Stethoscope } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { AmbulancesPage } from './admin/Ambulances'
import { AppointmentsPage, DashboardPage } from './admin/Appointments'
import { BannersPage } from './admin/Banners'
import { DoctorsPage } from './admin/Doctors'
import { HomePage } from './admin/HomePage'
import { OffersPage } from './admin/Offers'
import { PlacesPage } from './admin/Places'
import { SettingsPage } from './admin/Settings'

/* The menu of the Healthcare admin. Every page reads the module's API. */
export const healthcareAdmin: ModuleAdmin = {
  id: 'healthcare',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Appointments']],
    ['PEOPLE', ['Doctors', 'Home Care and Check-ups', 'Ambulances', 'Clinics and Hospitals']],
    ['CUSTOMER APP', ['Banners', 'App Home Page']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'appointments', label: 'Appointments', icon: CalendarDays, Content: AppointmentsPage },
    { slug: 'doctors', label: 'Doctors', icon: Stethoscope, Content: DoctorsPage },
    { slug: 'offers', label: 'Home Care and Check-ups', icon: HeartPulse, Content: OffersPage },
    { slug: 'ambulances', label: 'Ambulances', icon: Ambulance, Content: AmbulancesPage },
    { slug: 'banners', label: 'Banners', icon: Image, Content: BannersPage },
    { slug: 'app-home', label: 'App Home Page', icon: Smartphone, Content: HomePage },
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
