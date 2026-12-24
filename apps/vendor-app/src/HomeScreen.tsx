import type { User } from './auth'
import { partnerModules } from './partners'
import type { PartnerType } from './partners'
import { Box, Button, Link, Page, Strong, Text } from './ui'

/** Opens the module of the business the partner chose. The modules are listed in `partners.tsx`. */
export function HomeScreen({ user, type, onLogout, onChangeType }: { user: User; type: PartnerType; onLogout: () => void; onChangeType: () => void }) {
  const Module = partnerModules[type]
  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="Log out" onPress={onLogout} />
    </Box>
  )
  if (Module) return <Module account={account} name={user.name} onLogout={onLogout} phone={user.phone} />
  return (
    <Page title="Infinity Vendor">
      <Box>
        <Strong>This kind of business is not ready in the app yet</Strong>
        <Text tone="muted">We are still building it. You can choose another kind of business.</Text>
        <Link label="Choose another kind" onPress={onChangeType} />
      </Box>
      {account}
    </Page>
  )
}
