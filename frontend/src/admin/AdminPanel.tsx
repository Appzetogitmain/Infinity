import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Route, useParams } from 'react-router-dom'
import { adminOverviewSchema } from '@shared/contracts/admin'
import modules from '@shared/contracts/modules.json'
import { allowsModule } from '@shared/contracts/staff'
import { PanelApp } from '../shell/PanelApp'
import { adminSession } from '../shell/session'
import { useAccess } from './access'
import { AdminLayout } from './AdminLayout'
import { captainPages } from './captainPages'
import { customerPages } from './customerPages'
import { AdminPage } from './ui'
import { ModuleToggles } from './ModuleToggles'
import { AdminComingSoon } from './ComingSoon'
import { Dashboard } from './Dashboard'
import { AdminLoginPage } from './LoginPage'
import { pending } from './menu'
import { ModulePage } from './ModulePage'
import { pathOf } from './modules'
import { GlobalReports } from './reports'
import { sharedPages } from './sharedPages'
import { Customers } from './people/Customers'

/** All modules until the server says which are switched off. */
function useEnabledModules(isOwner: boolean) {
  const [enabled, setEnabled] = useState<{ id: string; name: string }[]>(modules)
  useEffect(() => {
    if (!isOwner) return
    adminSession.request('/overview', adminOverviewSchema).then(
      (data) => setEnabled(data.modules.filter((module) => module.enabled)),
      () => {} // the page being shown reports the error
    )
  }, [isOwner])
  return enabled
}

/** A module admin who types the address of another module is sent home. */
function OwnModule({ ids, children }: { ids: string[]; children: ReactNode }) {
  const { id = '' } = useParams()
  return ids.includes(id) ? children : <Navigate to="/admin" replace />
}

/** For a login whose role opens no module. */
function NoAccess() {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm text-slate-700">Your login does not open any module. Ask the main admin.</p>
      <button type="button" onClick={() => void adminSession.logout()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium">
        Log out
      </button>
    </div>
  )
}

export function AdminPanel() {
  const access = useAccess(adminSession.useUser()?.id)
  const enabled = useEnabledModules(access?.unrestricted === true)
  /** Set for a module admin: the modules of their role. They have no page outside these. */
  const own = access && !access.unrestricted ? modules.filter(({ id }) => allowsModule(access, id)) : undefined
  const frame = {
    base: '/admin',
    session: adminSession,
    login: <AdminLoginPage />,
    layout: (user: Parameters<typeof AdminLayout>[0]['user']) => {
      if (!access) return <p className="p-6 text-sm text-slate-500">Loading…</p>
      if (own && own.length === 0) return <NoAccess />
      return <AdminLayout user={user} modules={own ?? enabled} role={own && (access.role?.name ?? 'Module admin')} />
    },
  }

  if (own) {
    return (
      <PanelApp {...frame}>
        <Route index element={own[0] ? <Navigate to={pathOf(own[0].id, '')} replace /> : null} />
        <Route
          path="modules/:id/*"
          element={
            <OwnModule ids={own.map(({ id }) => id)}>
              <ModulePage />
            </OwnModule>
          }
        />
      </PanelApp>
    )
  }

  return (
    <PanelApp {...frame}>
      <Route index element={<Dashboard />} />
      <Route path="categories" element={<ModuleToggles />} />
      {/* Brand & Contact is part of Business Setup now. */}
      <Route path="settings/brand-contact" element={<Navigate to="/admin/settings/business-setup" replace />} />
      {/* Ride Commission is in the Taxi menu, as only rides use it. */}
      <Route path="captains/ride-commission" element={<Navigate to="/admin/modules/mobility/pricing/rider-commission" replace />} />
      <Route path="customers" element={<Customers />} />
      <Route path="customers/blocked" element={<Customers key="blocked" onlyBlocked />} />
      {customerPages.map(([path, title, Content]) => (
        <Route
          key={path}
          path={path}
          element={
            <AdminPage key={path} eyebrow="Customers" title={title}>
              <Content />
            </AdminPage>
          }
        />
      ))}
      <Route
        path="reports-analytics"
        element={
          <AdminPage eyebrow="Global" title="Reports & Analytics">
            <GlobalReports />
          </AdminPage>
        }
      />
      {sharedPages.map(([path, title, Content, eyebrow = 'Global']) => (
        <Route
          key={path}
          path={path}
          element={
            <AdminPage key={path} eyebrow={eyebrow} title={title}>
              <Content />
            </AdminPage>
          }
        />
      ))}
      {captainPages.map(([path, title, Content, eyebrow = 'Captain Management']) => (
        <Route
          key={path}
          path={path}
          element={
            <AdminPage key={path} eyebrow={eyebrow} title={title}>
              <Content />
            </AdminPage>
          }
        />
      ))}
      <Route path="modules/:id/*" element={<ModulePage />} />
      {pending.map(({ to, label }) => (
        <Route
          key={to}
          path={to.replace('/admin/', '')}
          element={<AdminComingSoon eyebrow="Global" title={label} />}
        />
      ))}
    </PanelApp>
  )
}
