import { staffAdminsSchema, staffRolesSchema } from '@shared/contracts/staff'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { Admins } from './Admins'
import { api } from './parts'
import { Roles } from './Roles'
import type { StaffModule } from './staffModule'

/** Both pages need both lists: an admin is given a role, and a role says how many admins have it. */
const fetchPage = async () => {
  const [admins, roles] = await Promise.all([api('/admins', staffAdminsSchema), api('/roles', staffRolesSchema)])
  return { admins, roles }
}

/** Staff accounts. Only an Owner (an admin without a role) can load it. */
export function AdminUsersPage() {
  const state = useLoad(fetchPage)
  const me = adminSession.useUser()
  return (
    <LoadState {...state}>
      {({ admins, roles }) => <Admins admins={admins} roles={roles} myId={me?.id} onChanged={state.reload} />}
    </LoadState>
  )
}

/**
 * The roles of the staff. The same screen for every module: `modules` says what a role can choose from, so this
 * file imports no module code. Only an Owner can load it.
 */
export function RolesPage({ modules }: { modules: StaffModule[] }) {
  const state = useLoad(fetchPage)
  return (
    <LoadState {...state}>
      {({ admins, roles }) => (
        <Roles roles={roles} modules={modules} ownerCount={admins.filter((admin) => !admin.role).length} onChanged={state.reload} />
      )}
    </LoadState>
  )
}
