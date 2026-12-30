import { useState, type FormEvent } from 'react'
import { OWNER_ROLE, staffAdminSchema, type StaffAdminDto, type StaffRoleDto } from '@shared/contracts/staff'
import { Switch, Text } from '@shared/web-ui'
import { EmptyState, Section } from '../ui'
import { ActionError, api, Badge, button, control, dateTime, Field, smallButton, Table, useAction } from './parts'

type Props = {
  admins: StaffAdminDto[]
  roles: StaffRoleDto[]
  /** The signed-in admin, who cannot switch off or demote themself. */
  myId?: string
  onChanged: () => Promise<unknown>
}
/** What the form at the top is doing. Without one, it adds an admin. */
type Open = { kind: 'edit' | 'password'; admin: StaffAdminDto }

const MIN_PASSWORD = 10

export function Admins({ admins, roles, myId, onChanged }: Props) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<Open>()
  const [notice, setNotice] = useState<string>()
  const [query, setQuery] = useState('')
  const close = () => setOpen(undefined)

  /** Sends one change, then loads the list again. */
  const change = (path: string, method: 'POST' | 'PUT', body: object, done?: string) =>
    run(async () => {
      setNotice(undefined)
      await api(path, staffAdminSchema, { method, body })
      await onChanged()
      setNotice(done)
    })

  const setActive = (admin: StaffAdminDto, isActive: boolean) => {
    if (!isActive && !window.confirm(`Switch off ${admin.name}? They are signed out at once and cannot sign in.`)) return
    void change(`/admins/${admin.id}`, 'PUT', { isActive })
  }

  const words = query.trim().toLowerCase()
  const shown = admins.filter((admin) => `${admin.name} ${admin.email}`.toLowerCase().includes(words))

  return (
    <>
      {open?.kind === 'password' ? (
        <Section
          title={`New password for ${open.admin.name}`}
          note={
            open.admin.id === myId
              ? 'You are signed out everywhere, also here, and sign in again with the new password'
              : 'They are signed out everywhere and sign in with the new password'
          }
        >
          <PasswordForm
            key={open.admin.id}
            busy={busy}
            onCancel={close}
            onSave={async (password) => {
              const saved = await change(`/admins/${open.admin.id}/password`, 'PUT', { password }, `The password of ${open.admin.name} was changed.`)
              if (saved) close()
            }}
          />
        </Section>
      ) : (
        <Section
          title={open ? `Change ${open.admin.name}` : 'Add an admin'}
          note={`An ${OWNER_ROLE} can open everything. Any other role opens only what the role lists.`}
        >
          <AdminForm
            key={open?.admin.id ?? 'new'}
            admin={open?.admin}
            roles={roles}
            isMe={open?.admin.id === myId}
            busy={busy}
            onCancel={close}
            onSave={async (body) => {
              const saved = open
                ? await change(`/admins/${open.admin.id}`, 'PUT', body)
                : await change('/admins', 'POST', body, 'The admin was added.')
              if (saved) close()
              return saved
            }}
          />
        </Section>
      )}
      <ActionError error={error} />
      {notice && <Text tone="success">{notice}</Text>}

      {admins.length === 0 ? (
        <EmptyState title="No admins yet" note="Add the first one above. Developer accounts are not shown here." />
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <input
              aria-label="Search"
              placeholder="Search..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={`${control} w-64`}
            />
          </div>
          <Table
            columns={['Name', 'Email', 'Role', 'Status', 'Last login', 'Actions']}
            rows={shown.map((admin) => {
              const isMe = admin.id === myId
              return {
                key: admin.id,
                cells: [
                  <span className="flex items-center gap-2 font-medium">
                    {admin.name}
                    {isMe && <Badge tone="plain">You</Badge>}
                  </span>,
                  admin.email,
                  admin.role ? admin.role.name : <Badge tone="good">{OWNER_ROLE}</Badge>,
                  <span className="flex items-center gap-2">
                    <Switch
                      label={`${admin.name} is switched on`}
                      checked={admin.isActive}
                      // Someone else has to switch off your account, so you cannot lock yourself out.
                      disabled={busy || isMe}
                      onChange={(isActive) => setActive(admin, isActive)}
                    />
                    <span className="text-xs text-neutral-500">{admin.isActive ? 'Active' : 'Switched off'}</span>
                  </span>,
                  admin.lastLoginAt ? dateTime(admin.lastLoginAt) : 'Never',
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} className={smallButton} onClick={() => setOpen({ kind: 'edit', admin })}>
                      Edit
                    </button>
                    <button type="button" disabled={busy} className={smallButton} onClick={() => setOpen({ kind: 'password', admin })}>
                      Reset password
                    </button>
                  </div>,
                ],
              }
            })}
          />
          {shown.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">No admin matches the search.</p>}
        </div>
      )}
    </>
  )
}

function AdminForm({
  admin,
  roles,
  isMe,
  busy,
  onSave,
  onCancel,
}: {
  /** The admin being changed. Without one, the form adds an admin. */
  admin?: StaffAdminDto
  roles: StaffRoleDto[]
  isMe: boolean
  busy: boolean
  onSave: (body: object) => Promise<boolean>
  onCancel: () => void
}) {
  const [name, setName] = useState(admin?.name ?? '')
  const [email, setEmail] = useState(admin?.email ?? '')
  const [password, setPassword] = useState('')
  /** "" is an Owner. */
  const [roleId, setRoleId] = useState(admin?.role?.id ?? '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const role = { roleId: roleId || null }
    // Your own role is not sent: the server refuses a change to it.
    const saved = await onSave(admin ? { name, ...(isMe ? {} : role) } : { name, email, password, ...role })
    if (saved && !admin) {
      setName('')
      setEmail('')
      setPassword('')
      setRoleId('')
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
      <Field label="Name">
        <input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={control} />
      </Field>
      <Field label="Email" note={admin ? 'The email cannot be changed.' : undefined}>
        <input
          type="email"
          required
          disabled={Boolean(admin)}
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={control}
        />
      </Field>
      {!admin && (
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
      )}
      <Field label="Role" note={isMe ? 'You cannot change your own role.' : undefined}>
        <select value={roleId} disabled={isMe} onChange={(e) => setRoleId(e.target.value)} className={control}>
          <option value="">{OWNER_ROLE} (everything)</option>
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
              {role.isActive ? '' : ' (switched off)'}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex items-center gap-2 pt-6">
        <button type="submit" disabled={busy} className={button}>
          {admin ? 'Save' : 'Add'}
        </button>
        {admin && (
          <button type="button" className={smallButton} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export function PasswordForm({ busy, onSave, onCancel }: { busy: boolean; onSave: (password: string) => Promise<void>; onCancel: () => void }) {
  const [password, setPassword] = useState('')
  return (
    <form
      className="grid items-start gap-4 sm:grid-cols-[minmax(0,24rem)_auto]"
      onSubmit={(e) => {
        e.preventDefault()
        void onSave(password)
      }}
    >
      <Field label="New password" note={`At least ${MIN_PASSWORD} characters. Tell it to them yourself.`}>
        <input
          type="password"
          required
          autoFocus
          minLength={MIN_PASSWORD}
          maxLength={200}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={control}
        />
      </Field>
      <div className="flex items-center gap-2 pt-6">
        <button type="submit" disabled={busy} className={button}>
          Set password
        </button>
        <button type="button" className={smallButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
