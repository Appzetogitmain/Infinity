import { staffAdminsSchema, staffRolesSchema } from '@shared/contracts/staff'
import { Text } from '@shared/web-ui'
import { Link } from 'react-router-dom'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { Admins } from './Admins'
import { moduleOfRole } from './kinds'
import { api } from './parts'
import { Roles } from './Roles'
import type { StaffModule } from './staffModule'

/** A role based admin is given a role, and a role says how many admins have it, so the pages ask for both. */
const fetchPage = async () => {
  const [admins, roles] = await Promise.all([api('/admins', staffAdminsSchema), api('/roles', staffRolesSchema)])
  return { admins, roles }
}

const named = (modules: StaffModule[]) => modules.map(({ id, label }) => ({ id, name: label }))

/*
 * The staff screens. The same for every module: `modules` says what a role can choose from, so this file imports no
 * module code. Only an Owner (an admin without a role) can load them.
 */

/** Admins who may open everything. */
export function AdminUsersPage() {
  const state = useLoad(fetchPage)
  const me = adminSession.useUser()
  return (
    <LoadState {...state}>
      {({ admins }) => <Admins admins={admins.filter((admin) => !admin.role)} myId={me?.id} onChanged={state.reload} />}
    </LoadState>
  )
}

/** Admins with a role that was made on the Roles page. */
export function RoleAdminsPage({ modules }: { modules: StaffModule[] }) {
  const state = useLoad(fetchPage)
  return (
    <LoadState {...state}>
      {({ admins, roles }) => {
        const custom = roles.filter((role) => !moduleOfRole(role, named(modules)))
        if (custom.length === 0) {
          return (
            <Text>
              Make a role first, under <Link to="/admin/roles" className="font-medium underline">Roles</Link>. Then add its admins here.
            </Text>
          )
        }
        const theirs = admins.filter((admin) => custom.some((role) => role.id === admin.role?.id))
        return <Admins admins={theirs} roles={custom} onChanged={state.reload} />
      }}
    </LoadState>
  )
}

/** The roles of role based admins. The roles of module admins are looked after by Module Admins. */
export function RolesPage({ modules }: { modules: StaffModule[] }) {
  const state = useLoad(fetchPage)
  return (
    <LoadState {...state}>
      {({ roles }) => (
        <Roles roles={roles.filter((role) => !moduleOfRole(role, named(modules)))} modules={modules} onChanged={state.reload} />
      )}
    </LoadState>
  )
}
