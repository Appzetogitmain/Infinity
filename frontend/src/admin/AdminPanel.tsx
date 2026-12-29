import { useEffect, useState } from 'react'
import { Navigate, Route } from 'react-router-dom'
import { adminOverviewSchema } from '@shared/contracts/admin'
import modules from '@shared/contracts/modules.json'
import { PanelApp } from '../shell/PanelApp'
import { adminSession } from '../shell/session'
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
import { GlobalReports } from './reports'
import { sharedPages } from './sharedPages'
import { Customers } from './people/Customers'

/** All modules until the server says which are switched off. */
function useEnabledModules(signedIn: boolean) {
  const [enabled, setEnabled] = useState<{ id: string; name: string }[]>(modules)
  useEffect(() => {
    if (!signedIn) return
    adminSession.request('/overview', adminOverviewSchema).then(
      (data) => setEnabled(data.modules.filter((module) => module.enabled)),
      () => {} // the page being shown reports the error
    )
  }, [signedIn])
  return enabled
}

export function AdminPanel() {
  const enabled = useEnabledModules(Boolean(adminSession.useUser()))

  return (
    <PanelApp
      base="/admin"
      session={adminSession}
      login={<AdminLoginPage />}
      layout={(user) => <AdminLayout user={user} modules={enabled} />}
    >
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
