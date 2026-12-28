import { Navigate, Route, Routes } from 'react-router-dom'
import { FitnessVendor } from '../modules/fitness/vendor'
import { VendorLoginPage } from './LoginPage'
import { useVendor } from './session'

/**
 * The web panel of partners. PLUG A MODULE IN HERE: a route with its id. Only Fitness is built, so it opens at once.
 * The server is the real gate; this only decides which screen to draw.
 */
export function VendorPanel() {
  const account = useVendor()
  if (!account) return <VendorLoginPage />
  return (
    <Routes>
      <Route path="fitness/*" element={<FitnessVendor key={account.id} account={account} />} />
      <Route path="*" element={<Navigate to="/vendor/fitness" replace />} />
    </Routes>
  )
}
