import { useState, type FormEvent } from 'react'
import {
  staffAdminSchema,
  staffAdminsSchema,
  staffRoleSchema,
  staffRolesSchema,
  type StaffAdminDto,
  type StaffRoleDto,
} from '@shared/contracts/staff'
import { Switch, Text } from '@shared/web-ui'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { EmptyState, Section } from '../ui'
import { PasswordForm } from './Admins'
import { ActionError, api, button, control, dateTime, Field, smallButton, Table, useAction } from './parts'

type Module = { id: string; name: string }

const MIN_PASSWORD = 10

/** The module a role opens whole, when that is all it opens. */
const moduleOfRole = (role?: StaffRoleDto) =>
  role && role.permissions.length === 1 && role.permissions[0]!.groups === '*' ? role.permissions[0]!.module : undefined

/** The role "Food Admin" of a module. It is made the first time an admin of the module is added. */
async function roleFor(module: Module, roles: StaffRoleDto[]) {
  const found = roles.find((role) => role.isActive && moduleOfRole(role) === module.id)
  if (found) return found.id
  const name = `${module.name} Admin`
  const taken = roles.some((role) => role.name.toLowerCase() === name.toLowerCase())
  const made = await api('/roles', staffRoleSchema, {
    method: 'POST',
    body: {
      name: taken ? `${name} (only ${module.name})` : name,
      description: `Opens only ${module.name}.`,
      permissions: [{ module: module.id, groups: '*' }],
    },
  })
  return made.id
}

const fetchPage = async () => {
  const [admins, roles] = await Promise.all([api('/admins', staffAdminsSchema), api('/roles', staffRolesSchema)])
  return { admins, roles }
}

/** One admin for one module, without making a role first. Only an Owner can load it. */
export function ModuleAdminsPage({ modules }: { modules: Module[] }) {
  const state = useLoad(fetchPage)
  return (
    <LoadState {...state}>
      {({ admins, roles }) => <Page modules={modules} admins={admins} roles={roles} onChanged={state.reload} />}
    </LoadState>
  )
}

function Page({
  modules,
  admins,
  roles,
  onChanged,
}: {
  modules: Module[]
  admins: StaffAdminDto[]
  roles: StaffRoleDto[]
  onChanged: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [moduleId, setModuleId] = useState(modules[0]!.id)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [resetting, setResetting] = useState<StaffAdminDto>()
  const [notice, setNotice] = useState<string>()

  const add = (event: FormEvent) => {
    event.preventDefault()
    const module = modules.find((one) => one.id === moduleId)!
    void run(async () => {
      setNotice(undefined)
      const roleId = await roleFor(module, roles)
      await api('/admins', staffAdminSchema, { method: 'POST', body: { name, email, password, roleId } })
      setName('')
      setEmail('')
      setPassword('')
      await onChanged()
      setNotice(`The ${module.name} admin was added. They sign in here with this email and password.`)
    })
  }

  const change = (path: string, body: object, done?: string) =>
    run(async () => {
      setNotice(undefined)
      await api(path, staffAdminSchema, { method: 'PUT', body })
      await onChanged()
      setNotice(done)
    })

  const setActive = (admin: StaffAdminDto, isActive: boolean) => {
    if (!isActive && !window.confirm(`Switch off ${admin.name}? They are signed out at once and cannot sign in.`)) return
    void change(`/admins/${admin.id}`, { isActive })
  }

  const rows = admins.flatMap((admin) => {
    const module = moduleOfRole(roles.find((role) => role.id === admin.role?.id))
    return module ? [{ admin, module: modules.find((one) => one.id === module)?.name ?? module }] : []
  })

  return (
    <>
      {resetting ? (
        <Section title={`New password for ${resetting.name}`} note="They are signed out everywhere and sign in with the new password">
          <PasswordForm
            key={resetting.id}
            busy={busy}
            onCancel={() => setResetting(undefined)}
            onSave={async (next) => {
              const saved = await change(`/admins/${resetting.id}/password`, { password: next }, `The password of ${resetting.name} was changed.`)
              if (saved) setResetting(undefined)
            }}
          />
        </Section>
      ) : (
        <Section title="Add a module admin" note="They see only the module you choose: no other module and nothing in Global.">
          <form onSubmit={add} className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
            <Field label="Module">
              <select value={moduleId} onChange={(e) => setModuleId(e.target.value)} className={control}>
                {modules.map((module) => (
                  <option key={module.id} value={module.id}>
                    {module.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Name">
              <input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={control} />
            </Field>
            <Field label="Email">
              <input type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={control} />
            </Field>
            <Field label="Password" note={`At least ${MIN_PASSWORD} characters. Tell it to them yourself.`}>
              <input
                type="password"
                required
                minLength={MIN_PASSWORD}
                maxLength={200}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={control}
              />
            </Field>
            <div className="pt-6">
              <button type="submit" disabled={busy} className={button}>
                Add
              </button>
            </div>
          </form>
        </Section>
      )}
      <ActionError error={error} />
      {notice && <Text tone="success">{notice}</Text>}

      {rows.length === 0 ? (
        <EmptyState title="No module admins yet" note="Add the first one above." />
      ) : (
        <Table
          columns={['Module', 'Name', 'Email', 'Status', 'Last login', 'Actions']}
          rows={rows.map(({ admin, module }) => ({
            key: admin.id,
            cells: [
              <span className="font-medium">{module}</span>,
              admin.name,
              admin.email,
              <span className="flex items-center gap-2">
                <Switch
                  label={`${admin.name} is switched on`}
                  checked={admin.isActive}
                  disabled={busy}
                  onChange={(isActive) => setActive(admin, isActive)}
                />
                <span className="text-xs text-neutral-500">{admin.isActive ? 'Active' : 'Switched off'}</span>
              </span>,
              admin.lastLoginAt ? dateTime(admin.lastLoginAt) : 'Never',
              <button type="button" disabled={busy} className={smallButton} onClick={() => setResetting(admin)}>
                Reset password
              </button>,
            ],
          }))}
        />
      )}
    </>
  )
}
