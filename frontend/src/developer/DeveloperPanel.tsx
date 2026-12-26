import { Route } from 'react-router-dom'
import { Toaster } from 'sonner'
import { PanelApp } from '../shell/PanelApp'
import { developerSession } from '../shell/session'
import DeveloperLayout from './components/DeveloperLayout'
import { DeveloperLoginPage } from './LoginPage'
import Accounts from './pages/Accounts'
import AppKeys from './pages/AppKeys'
import Dashboard from './pages/Dashboard'
import FeatureFlags from './pages/FeatureFlags'
import ImageStorage from './pages/ImageStorage'
import Keys from './pages/Keys'
import OrderSounds from './pages/OrderSounds'
import WebsiteSound from './pages/WebsiteSound'
import './developer.css'

/**
 * The developer panel, copied from Aodo (the .jsx files). Its own sign-in and session;
 * nothing in the admin panel links here.
 */
export function DeveloperPanel() {
  return (
    <>
      <Toaster position="top-right" richColors />
      <PanelApp
        base="/developer"
        session={developerSession}
        login={<DeveloperLoginPage />}
        layout={(user) => <DeveloperLayout user={user} />}
      >
        <Route index element={<Dashboard />} />
        <Route path="feature-flags" element={<FeatureFlags />} />
        <Route path="keys" element={<Keys />} />
        <Route path="app-keys" element={<AppKeys />} />
        <Route path="image-storage" element={<ImageStorage />} />
        <Route path="order-sounds" element={<OrderSounds />} />
        <Route path="website-sound" element={<WebsiteSound />} />
        <Route path="accounts" element={<Accounts />} />
      </PanelApp>
    </>
  )
}
