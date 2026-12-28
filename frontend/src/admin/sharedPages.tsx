import { createElement, type ComponentType } from 'react'
import { foodContentPages, foodNotificationsPage, foodSettingsPages } from '../modules/food/admin'
import { grocerySafetyPage } from '../modules/grocery/admin'
import { mobilitySupportPages as rides } from '../modules/mobility/admin'
import { moduleNames } from './menu'
import { moduleAdmins } from './modules'
import { AdminUsersPage, staffModuleOf } from './staff'
import { supportPage } from './support'
import { tabbed } from './tabbed'

/** Who may sign in to the panel, and which parts of each module a role may open. */
const AdminUsers = () =>
  createElement(AdminUsersPage, {
    modules: Object.values(moduleAdmins).map((admin) => staffModuleOf(admin, moduleNames[admin.id] ?? admin.id)),
  })

/** Help, safety and staff: what each page shows, under /admin/. No module has these in its own menu. */
export const sharedPages: [path: string, title: string, Content: ComponentType][] = [
  [
    'support-tickets',
    'Support Tickets',
    tabbed([['All modules', supportPage({ kind: 'ticket', title: 'Support Tickets' })], ['Ride tickets', rides.tickets], ['Ride ticket topics', rides.topics]]),
  ],
  ['contact-messages', 'Contact Messages', supportPage({ kind: 'enquiry', title: 'Contact Messages' })],
  ['safety', 'Safety & SOS', tabbed([['Ride SOS', rides.sos], ['Grocery reports', grocerySafetyPage], ['Emergency settings', rides.safety]])],
  ['content', 'Content & Policies', tabbed(foodContentPages)],
  ['settings', 'Settings', tabbed(foodSettingsPages)],
  ['notifications', 'Notifications', foodNotificationsPage],
  ['admin-users', 'Admin Users & Roles', AdminUsers],
]
