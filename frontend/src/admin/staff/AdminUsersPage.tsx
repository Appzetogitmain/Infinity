import { useState } from 'react'
import { staffAdminsSchema, staffRolesSchema } from '@shared/contracts/staff'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { Admins } from './Admins'
import { api } from './parts'
import { Roles } from './Roles'
import type { StaffModule } from './staffModule'

const tabs = ['Admins', 'Roles'] as const

const fetchPage = async () => {
  const [admins, roles] = await Promise.all([api('/admins', staffAdminsSchema), api('/roles', staffRolesSchema)])
  return { admins, roles }
}

/**
 * Staff accounts and their roles. The same screen for every module: `modules` says what a role can choose from,
 * so this file imports no module code. Only an Owner (an admin without a role) can load it.
 */
export function AdminUsersPage({ modules }: { modules: StaffModule[] }) {
  const state = useLoad(fetchPage)
  const me = adminSession.useUser()
  const [tab, setTab] = useState<(typeof tabs)[number]>('Admins')

  return (
    <LoadState {...state}>
      {({ admins, roles }) => (
        <>
          <div className="flex w-fit gap-1 rounded-lg bg-neutral-100 p-1">
            {tabs.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={item === tab}
                onClick={() => setTab(item)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${item === tab ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
              >
                {item} ({item === 'Admins' ? admins.length : roles.length})
              </button>
            ))}
          </div>
          {tab === 'Admins' ? (
            <Admins admins={admins} roles={roles} myId={me?.id} onChanged={state.reload} />
          ) : (
            <Roles
              roles={roles}
              modules={modules}
              ownerCount={admins.filter((admin) => !admin.role).length}
              onChanged={state.reload}
            />
          )}
        </>
      )}
    </LoadState>
  )
}
