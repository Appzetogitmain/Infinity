import { useState } from 'react'
import { moduleVisibilitiesSchema, type ModuleVisibility } from '@shared/contracts/admin'
import { Switch } from '@shared/web-ui'
import { LoadState } from '../shell/Page'
import { adminSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'
import { lookOf } from './ModuleSwitcher'
import { AdminPage } from './ui'

const fetchModules = () => adminSession.request('/modules', moduleVisibilitiesSchema)

/** One switch for each module: whether customers see it. The developer panel switches its server off. */
export function ModuleToggles() {
  const state = useLoad(fetchModules)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<string>()

  async function toggle(id: string, shown: boolean) {
    setBusy(id)
    setError(undefined)
    try {
      state.setData(await adminSession.request('/modules', moduleVisibilitiesSchema, { method: 'PATCH', body: { [id]: shown } }))
    } catch (reason) {
      setError((reason as Error).message)
    }
    setBusy('')
  }

  return (
    <AdminPage eyebrow="Global" title="Modules Toggle">
      <p className="text-sm text-neutral-500">Switch a module off to hide it from customers. Orders already placed go on as usual.</p>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
      <LoadState {...state}>
        {(modules) => (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {modules.map((module) => (
              <ModuleCard key={module.id} module={module} busy={busy === module.id} onToggle={(shown) => void toggle(module.id, shown)} />
            ))}
          </ul>
        )}
      </LoadState>
    </AdminPage>
  )
}

function ModuleCard({ module, busy, onToggle }: { module: ModuleVisibility; busy: boolean; onToggle: (shown: boolean) => void }) {
  const { icon: Icon, box } = lookOf(module.id)
  const isVisible = module.enabled && module.shown
  const status = !module.enabled ? 'Switched off by the developer' : module.shown ? 'Shown to customers' : 'Hidden from customers'
  return (
    <li className="flex items-center gap-4 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md">
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl border ${box} ${isVisible ? '' : 'opacity-40 grayscale'}`}>
        <Icon size={22} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-semibold text-neutral-900">{module.name}</span>
        <span className={`block text-xs font-medium ${isVisible ? 'text-emerald-600' : 'text-neutral-500'}`}>{status}</span>
      </span>
      <Switch label={`Show ${module.name}`} checked={isVisible} disabled={busy || !module.enabled} onChange={onToggle} />
    </li>
  )
}
