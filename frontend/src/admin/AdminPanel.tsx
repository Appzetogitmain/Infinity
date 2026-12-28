import { useEffect, useState } from 'react'
import { Route } from 'react-router-dom'
import { adminOverviewSchema } from '@shared/contracts/admin'
import modules from '@shared/contracts/modules.json'
import { PanelApp } from '../shell/PanelApp'
import { adminSession } from '../shell/session'
import { AdminLayout } from './AdminLayout'
import { captainPages } from './captainPages'
import { AdminPage } from './ui'
import { Categories } from './Categories'
import { AdminComingSoon } from './ComingSoon'
import { Dashboard } from './Dashboard'
import { AdminLoginPage } from './LoginPage'
import { pending } from './menu'
import { ModulePage } from './ModulePage'
import { PartnerDocuments } from './partners/PartnerApplications'
import { Captains } from './people/Captains'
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
      <Route path="categories" element={<Categories />} />
      <Route path="customers" element={<Customers />} />
      <Route path="customers/blocked" element={<Customers key="blocked" onlyBlocked />} />
      <Route path="captains/jobs" element={<Captains />} />
      {captainPages.map(([path, title, Content]) => (
        <Route
          key={path}
          path={path}
          element={
            <AdminPage key={path} eyebrow="Captains" title={title}>
              <Content />
            </AdminPage>
          }
        />
      ))}
      <Route path="partner-documents" element={<PartnerDocuments />} />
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
