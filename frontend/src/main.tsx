import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { applyTheme } from '@shared/web-ui'
import { AdminPanel } from './admin/AdminPanel'
import { DeveloperPanel } from './developer/DeveloperPanel'
import { VendorPanel } from './vendor/VendorPanel'
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
import './index.css'

applyTheme()
const router = createBrowserRouter([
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
