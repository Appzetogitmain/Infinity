import { HealthCard } from '@shared/web-ui/HealthCard'
import { api } from './api'

export function HomePage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Infinity Vendor</h1>
      <HealthCard api={api} />
    </main>
  )
}
