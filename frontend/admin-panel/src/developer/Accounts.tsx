import { developerAccountsSchema } from '@shared/contracts/admin'
import { Card, Text } from '@shared/web-ui'
import { LoadState, Page } from '../shell/Page'
import { developerSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'

const fetchAccounts = () => developerSession.request('/accounts', developerAccountsSchema)

export function Accounts() {
  const state = useLoad(fetchAccounts)

  return (
    <Page
      title="Developers"
      description="Accounts that can open this panel. Access is given only on the server, with npm run admin:create."
    >
      <LoadState {...state}>
        {(accounts) => (
          <Card title="Developer accounts">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-text-muted">
                  <tr>
                    {['Name', 'Email', 'Status', 'Last sign-in'].map((heading) => (
                      <th key={heading} className="py-2 pr-4 font-medium">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.id} className="border-t border-border">
                      <td className="py-2 pr-4">{account.name}</td>
                      <td className="py-2 pr-4">{account.email}</td>
                      <td className="py-2 pr-4">{account.isActive ? 'Active' : 'Deactivated'}</td>
                      <td className="py-2">
                        {account.lastLoginAt
                          ? new Date(account.lastLoginAt).toLocaleString()
                          : 'Never'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!accounts.length && <Text tone="muted">No developer accounts.</Text>}
          </Card>
        )}
      </LoadState>
    </Page>
  )
}
