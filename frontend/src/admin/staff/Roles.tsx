import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { OWNER_ROLE, staffRoleSchema, type StaffPermission, type StaffRoleDto } from '@shared/contracts/staff'
import { Switch } from '@shared/web-ui'
import { EmptyState, Section } from '../ui'
import { ActionError, api, Badge, button, control, Field, smallButton, Table, Two, useAction } from './parts'
import type { StaffModule } from './staffModule'

type Props = {
  roles: StaffRoleDto[]
  modules: StaffModule[]
  /** How many admins have no role. */
  ownerCount: number
  onChanged: () => Promise<unknown>
}
/** Module id to its chosen groups. "*" is the whole module, also the groups added to it later. */
type Chosen = Record<string, StaffPermission['groups']>
type RoleBody = { name: string; description: string; permissions: StaffPermission[] }

const people = (count: number) => `${count} ${count === 1 ? 'admin' : 'admins'}`

export function Roles({ roles, modules, ownerCount, onChanged }: Props) {
  const { run, busy, error } = useAction()
  /** The role being changed. Without one, the form adds a role. */
  const [editing, setEditing] = useState<StaffRoleDto>()
  const labelOf = (id: string) => modules.find((module) => module.id === id)?.label ?? id

  const save = (body: object, id?: string) =>
    run(async () => {
      await api(`/roles${id ? `/${id}` : ''}`, staffRoleSchema, { method: id ? 'PUT' : 'POST', body })
      await onChanged()
    })
  const setActive = (role: StaffRoleDto, isActive: boolean) => {
    const warning = `Switch off "${role.name}"? ${people(role.adminCount)} with this role will not be able to open anything.`
    if (!isActive && role.adminCount > 0 && !window.confirm(warning)) return
    void save({ isActive }, role.id)
  }
  const remove = (role: StaffRoleDto) => {
    if (!window.confirm(`Delete the role "${role.name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/roles/${role.id}`, z.null(), { method: 'DELETE' })
      if (editing?.id === role.id) setEditing(undefined)
      await onChanged()
    })
  }
  const access = (role: StaffRoleDto) => {
    const text = role.permissions
      .map(({ module, groups }) => `${labelOf(module)}: ${groups === '*' ? 'everything' : groups.join(', ')}`)
      .join(' · ')
    return (
      <div className="max-w-md truncate" title={text}>
        {text || 'Nothing'}
      </div>
    )
  }

  return (
    <>
      <Section
        title={editing ? `Change "${editing.name}"` : 'Add a role'}
        note="Tick what the admins with this role may open. Everything else stays closed for them."
      >
        <RoleForm
          key={editing?.id ?? 'new'}
          role={editing}
          modules={modules}
          busy={busy}
          onCancel={() => setEditing(undefined)}
          onSave={async (body) => {
            const saved = await save(body, editing?.id)
            if (saved) setEditing(undefined)
            return saved
          }}
        />
        <ActionError error={error} />
      </Section>

      {roles.length === 0 ? (
        <EmptyState
          title="No roles yet"
          note={`Every admin is an ${OWNER_ROLE} and can open everything. Add a role above to limit an account.`}
        />
      ) : (
        <Table
          columns={['Role', 'Access', 'Admins', 'Active', 'Actions']}
          rows={[
            {
              key: 'owner',
              cells: [
                <Two top={OWNER_ROLE} bottom="Built in. For an admin without a role." />,
                'Everything, and the only one who manages admins and roles',
                ownerCount,
                <Badge tone="good">Always</Badge>,
                <span className="text-xs text-neutral-400">Cannot be changed</span>,
              ],
            },
            ...roles.map((role) => ({
              key: role.id,
              cells: [
                <Two top={role.name} bottom={role.description} />,
                access(role),
                role.adminCount,
                <Switch label={`${role.name} is active`} checked={role.isActive} disabled={busy} onChange={(isActive) => setActive(role, isActive)} />,
                <div className="flex gap-2">
                  <button type="button" disabled={busy} className={smallButton} onClick={() => setEditing(role)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy || role.adminCount > 0}
                    title={role.adminCount > 0 ? 'Admins have this role. Give them another role first, or switch it off.' : undefined}
                    className={smallButton}
                    onClick={() => remove(role)}
                  >
                    Delete
                  </button>
                </div>,
              ],
            })),
          ]}
        />
      )}
    </>
  )
}

function RoleForm({
  role,
  modules,
  busy,
  onSave,
  onCancel,
}: {
  /** The role being changed. Without one, the form adds a role. */
  role?: StaffRoleDto
  modules: StaffModule[]
  busy: boolean
  onSave: (body: RoleBody) => Promise<boolean>
  onCancel: () => void
}) {
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [chosen, setChosen] = useState<Chosen>(() =>
    Object.fromEntries((role?.permissions ?? []).map((item) => [item.module, item.groups]))
  )
  const set = (module: string, groups: Chosen[string]) => setChosen((now) => ({ ...now, [module]: groups }))
  // A module this screen was not given keeps what it has, so saving here does not take it away.
  const kept = Object.keys(chosen).filter((id) => !modules.some((module) => module.id === id))

  async function submit(event: FormEvent) {
    event.preventDefault()
    const permissions = Object.entries(chosen)
      .filter(([, groups]) => groups.length > 0)
      .map(([module, groups]) => ({ module, groups }))
    const saved = await onSave({ name, description, permissions })
    if (saved && !role) {
      setName('')
      setDescription('')
      setChosen({})
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <div className="grid items-start gap-4 md:grid-cols-[1fr_2fr]">
        <Field label="Name">
          <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={control} />
        </Field>
        <Field label="Description (optional)">
          <input maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} className={control} />
        </Field>
      </div>

      {modules.length === 0 && <p className="text-sm text-neutral-500">This screen was given no modules to choose from.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {modules.map((module) => {
          const picked = chosen[module.id] ?? []
          const all = picked === '*'
          const groups = picked === '*' ? [] : picked
          return (
            <fieldset key={module.id} className="rounded-xl border border-neutral-200 p-4">
              <legend className="px-1 text-sm font-semibold">{module.label}</legend>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={all} onChange={(e) => set(module.id, e.target.checked ? '*' : [])} />
                Everything in {module.label}
              </label>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {module.groups.map((group) => (
                  <label key={group} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      // "Everything" also covers groups that are added later, so the single boxes are not used with it.
                      disabled={all}
                      checked={all || groups.includes(group)}
                      onChange={(e) =>
                        set(module.id, e.target.checked ? [...groups, group] : groups.filter((item) => item !== group))
                      }
                    />
                    {group}
                  </label>
                ))}
              </div>
            </fieldset>
          )
        })}
      </div>
      {kept.length > 0 && <p className="text-xs text-neutral-500">This role also keeps its access to: {kept.join(', ')}.</p>}

      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className={button}>
          {role ? 'Save' : 'Add'}
        </button>
        {role && (
          <button type="button" className={smallButton} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
