import { developerOverviewSchema } from '@shared/contracts/admin'
import { Button, Card, Text } from '@shared/web-ui'
import { LoadState, Page, Stat } from '../shell/Page'
import { developerSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'

const fetchOverview = () => developerSession.request('/overview', developerOverviewSchema)

const uptime = (seconds: number) =>
  `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`

export function DeveloperDashboard() {
  const state = useLoad(fetchOverview)

  return (
    <Page title="Dashboard" description="Live status of the API server that answered this request.">
      <LoadState {...state}>
        {(data) => (
          <>
            <Card title="Health">
              {Object.entries(data.services).map(([name, value]) => (
                <Text key={name} tone={value === 'up' ? 'success' : 'danger'}>
                  {name}: {value}
                </Text>
              ))}
              <Button variant="secondary" onClick={() => void state.reload()}>
                Check again
              </Button>
            </Card>
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Version" value={data.version} />
              <Stat label="Environment" value={data.environment} />
              <Stat label="Node" value={data.node} />
              <Stat label="Uptime" value={uptime(data.uptimeSeconds)} />
              <Stat label="Memory" value={`${data.memoryMb} MB`} />
              <Stat
                label="Modules on"
                value={`${data.modules.filter((m) => m.enabled).length} of ${data.modules.length}`}
              />
            </div>
          </>
        )}
      </LoadState>
    </Page>
  )
}
