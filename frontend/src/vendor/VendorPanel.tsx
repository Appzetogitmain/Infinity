import { HealthCard } from '@shared/web-ui/HealthCard'
import { createApiClient } from '@shared/contracts/http'

const api = createApiClient(import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1')

export function VendorPanel() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Infinity Vendor</h1>
      <HealthCard api={api} />
    </main>
  )
}
