import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { applyTheme } from '@shared/web-ui'
import { AdminPanel } from './admin/AdminPanel'
import { DeveloperPanel } from './developer/DeveloperPanel'
import { loadBrand } from './shell/brand'
import { VendorPanel } from './vendor/VendorPanel'
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
import './index.css'

applyTheme()
void loadBrand()
const router = createBrowserRouter([
  // Loaded only when "/" is opened, so the panels do not carry the landing page.
  {
    path: '/',
    lazy: async () => ({ Component: (await import('./landing/LandingPage')).LandingPage }),
    // Shown for the moment the page's own code takes to arrive.
    hydrateFallbackElement: <div className="min-h-screen bg-surface" />,
  },
  { path: '/developer/*', element: <DeveloperPanel /> },
  { path: '/admin/*', element: <AdminPanel /> },
  { path: '/vendor/*', element: <VendorPanel /> },
  { path: '*', element: <Navigate to="/admin" replace /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
)
