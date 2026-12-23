import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import type { Staff } from '@shared/contracts/admin'
import type { Session } from './session'

/**
 * One panel: its sign-in page and its signed-in pages. The server is the real gate;
 * these guards only decide which screen to draw.
 */
export function PanelApp({
  base,
  session,
  login,
  layout,
  children,
}: {
  base: string
  session: Session
  /** The panel's sign-in page. */
  login: React.ReactNode
  /** Sidebar and header around the signed-in pages. */
  layout: (user: Staff) => React.ReactNode
  /** <Route> elements shown after sign-in. */
  children: React.ReactNode
}) {
  const user = session.useUser()
  const home = base || '/'

  return (
    <Routes>
      <Route
        path="login"
        element={user ? <Navigate to={home} replace /> : login}
      />
      <Route element={user ? <Outlet /> : <Navigate to={`${base}/login`} replace />}>
        {user && (
          <Route element={layout(user)}>
            {children}
          </Route>
        )}
        <Route path="*" element={<Navigate to={home} replace />} />
      </Route>
    </Routes>
  )
}
