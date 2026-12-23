import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { applyTheme } from '@shared/web-ui'
import { HomePage } from './HomePage'
import './index.css'

applyTheme()
const router = createBrowserRouter([{ path: '/', element: <HomePage /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
)
