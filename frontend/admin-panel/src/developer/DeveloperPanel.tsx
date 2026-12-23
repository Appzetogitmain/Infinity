import { Flag, ImageIcon, KeyRound, LayoutDashboard, Smartphone, Users } from 'lucide-react'
import { Route } from 'react-router-dom'
import type { MenuGroup } from '../shell/menu'
import { ComingSoon } from '../shell/Page'
import { PanelApp } from '../shell/PanelApp'
import { PanelLayout } from '../shell/PanelLayout'
import { developerSession } from '../shell/session'
import { Accounts } from './Accounts'
import { DeveloperDashboard } from './Dashboard'
import { FeatureFlags } from './FeatureFlags'
import { DeveloperLoginPage } from './LoginPage'

const at = (path: string) => `/developer${path}`

const menu: MenuGroup[] = [
  { items: [{ to: at(''), label: 'Dashboard', icon: LayoutDashboard }] },
  { section: 'Platform', items: [{ to: at('/feature-flags'), label: 'Feature Flags', icon: Flag }] },
  {
    section: 'Configuration',
    items: [
      { to: at('/keys'), label: 'Environment & Keys', icon: KeyRound },
      { to: at('/app-keys'), label: 'Mobile App Keys', icon: Smartphone },
      { to: at('/image-storage'), label: 'Image Storage', icon: ImageIcon },
    ],
  },
  { section: 'Access', items: [{ to: at('/accounts'), label: 'Developers', icon: Users }] },
]

/** Its own sign-in and session. Nothing in the admin panel links here. */
export function DeveloperPanel() {
  return (
    <PanelApp
      base="/developer"
      session={developerSession}
      layout={(user) => (
        <PanelLayout title="Developer Panel" menu={menu} session={developerSession} user={user} />
      )}
      login={<DeveloperLoginPage />}
    >
      <Route index element={<DeveloperDashboard />} />
      <Route path="feature-flags" element={<FeatureFlags />} />
      <Route path="keys" element={<ComingSoon title="Environment & Keys" />} />
      <Route path="app-keys" element={<ComingSoon title="Mobile App Keys" />} />
      <Route path="image-storage" element={<ComingSoon title="Image Storage" />} />
      <Route path="accounts" element={<Accounts />} />
    </PanelApp>
  )
}
