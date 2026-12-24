import type { User } from './auth'
import { Food } from './modules/food'
import { Box, Strong, Button, Text } from './ui'

/** Restaurant is the only business type that is built, so this is always the Food module. */
export function HomeScreen({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <Food
      account={
        <Box>
          <Strong>Your login</Strong>
          <Text tone="muted">+91 {user.phone}</Text>
          <Button label="Log out" onPress={onLogout} />
        </Box>
      }
      phone={user.phone}
    />
  )
}
