import { createElement, type ComponentType } from 'react'
import { foodContentPages, foodNotificationsPage } from '../modules/food/admin'
import { grocerySafetyPage } from '../modules/grocery/admin'
import { mobilitySupportPages as rides } from '../modules/mobility/admin'
import { moduleNames } from './menu'
import { moduleAdmins } from './modules'
import { BusinessSetupPage } from './settings/Business'
import { CancellationRulesPage } from './settings/Cancellation'
import { PaymentModesPage } from './settings/PaymentModes'
import { AdminUsersPage, ModuleAdminsPage, RoleAdminsPage, RolesPage, staffModuleOf } from './staff'
import { supportPage } from './support'
import { tabbed } from './tabbed'

type SharedPage = [path: string, title: string, Content: ComponentType, eyebrow?: string]

/** What a role can choose from: the pages of every module. */
const roleChoices = () => Object.values(moduleAdmins).map((admin) => staffModuleOf(admin, moduleNames[admin.id] ?? admin.id))
const StaffRoles = () => createElement(RolesPage, { modules: roleChoices() })
const RoleAdmins = () => createElement(RoleAdminsPage, { modules: roleChoices() })

/** An admin for one module, added without making a role first. */
const ModuleAdmins = () =>
  createElement(ModuleAdminsPage, {
    modules: [...new Set(['food', 'grocery', ...Object.keys(moduleAdmins)])].map((id) => ({ id, name: moduleNames[id] ?? id })),
  })

/** One page for each button of a sidebar heading, at /admin/<heading>/<label>. */
const underHeading = (dir: string, eyebrow: string, pages: [label: string, Content: ComponentType][]) =>
  pages.map(([label, Content]): SharedPage => [`${dir}/${label.toLowerCase().replace(/[^a-z]+/g, '-')}`, label, Content, eyebrow])

/** Help, safety, content, settings and staff: what each page shows, under /admin/. No module has these in its own menu. */
export const sharedPages: SharedPage[] = [
  [
    'support-tickets',
    'Support Tickets',
    tabbed([['All modules', supportPage({ kind: 'ticket', title: 'Support Tickets' })], ['Ride tickets', rides.tickets], ['Ride ticket topics', rides.topics]]),
  ],
  ['contact-messages', 'Contact Messages', supportPage({ kind: 'enquiry', title: 'Contact Messages' })],
  ['safety', 'Safety & SOS', tabbed([['Ride SOS', rides.sos], ['Grocery reports', grocerySafetyPage], ['Emergency settings', rides.safety]])],
  ...underHeading('content', 'Content & Policies', foodContentPages),
  ...underHeading('settings', 'Settings', [['Business Setup', BusinessSetupPage], ['Payment Modes', PaymentModesPage], ['Cancellation Rules', CancellationRulesPage]]),
  ['notifications', 'Broadcast Notifications', foodNotificationsPage],
  ['admin-users', 'Admins', AdminUsersPage],
  ['module-admins', 'Module Admins', ModuleAdmins],
  ['role-admins', 'Role Based Admins', RoleAdmins],
  ['roles', 'Roles', StaffRoles],
]
