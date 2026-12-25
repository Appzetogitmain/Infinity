import type { User } from './auth'
import { Apply } from './apply/Apply'
import { partnerModules } from './partners'
import type { PartnerType } from './partners'

/** Opens the module of the business the partner chose, or its registration while that module is not built. */
export function HomeScreen({ user, type, onLogout, onChangeType }: { user: User; type: PartnerType; onLogout: () => void; onChangeType: () => void }) {
  const Module = partnerModules[type]
  if (Module) return <Module onLogout={onLogout} user={user} />
  if (type === 'restaurant' || type === 'seller') return null // they always have a module
  return <Apply business={type} key={type} onChangeType={onChangeType} onLogout={onLogout} user={user} />
}
