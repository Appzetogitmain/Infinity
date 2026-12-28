import { useEffect, useState } from 'react'
import { Route } from 'react-router-dom'
import { adminOverviewSchema } from '@shared/contracts/admin'
import modules from '@shared/contracts/modules.json'
import { PanelApp } from '../shell/PanelApp'
import { adminSession } from '../shell/session'
import { AdminLayout } from './AdminLayout'
import { Categories } from './Categories'
import { AdminComingSoon } from './ComingSoon'
import { Dashboard } from './Dashboard'
import { AdminLoginPage } from './LoginPage'
import { pending } from './menu'
import { ModulePage } from './ModulePage'
import { PartnerApplications } from './partners/PartnerApplications'
import { Vendors } from './Vendors'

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
      <Route path="partner-applications" element={<PartnerApplications />} />
      <Route path="vendors" element={<Vendors />} />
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
