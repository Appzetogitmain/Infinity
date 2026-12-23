import { useState } from 'react'
import { moduleFlagsSchema, type ModuleFlag } from '@shared/contracts/admin'
import { Card, Switch, Text } from '@shared/web-ui'
import { LoadState, Page } from '../shell/Page'
import { developerSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'

const fetchFlags = () => developerSession.request('/feature-flags', moduleFlagsSchema)

export function FeatureFlags() {
  const state = useLoad(fetchFlags)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function toggle(module: ModuleFlag, enabled: boolean) {
    setSaving(true)
    setError(undefined)
    try {
      state.setData(
        await developerSession.request('/feature-flags', moduleFlagsSchema, {
          method: 'PATCH',
          body: { [module.id]: enabled },
        })
      )
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page
      title="Feature Flags"
      description="A module switched off stops answering on the API and leaves the admin sidebar. No data is deleted. Changes save at once."
    >
      <LoadState {...state}>
        {(modules) => (
          <Card title="Modules">
            {error && <Text tone="danger">{error}</Text>}
            {modules.map((module) => (
              <div key={module.id} className="flex items-center justify-between gap-4">
                <Text>{module.name}</Text>
                <Switch
                  label={module.name}
                  checked={module.enabled}
                  disabled={saving}
                  onChange={(enabled) => void toggle(module, enabled)}
                />
              </div>
            ))}
          </Card>
        )}
      </LoadState>
    </Page>
  )
}
