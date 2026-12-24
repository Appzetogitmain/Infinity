import { describe, expect, it } from 'vitest'
import {
  allowsGroup,
  allowsModule,
  createStaffAdminSchema,
  createStaffRoleSchema,
  resetStaffPasswordSchema,
  updateStaffAdminSchema,
} from '@contracts/staff'
import { ApiError } from '../../utils/ApiError'
import { accessFrom, checkAdminChange, checkRoleName, cleanPermissions, readPermissions, type AdminState } from './staff.rules'

const me = '019b0000-0000-7000-8000-000000000001'
const other = '019b0000-0000-7000-8000-000000000002'
const roleId = '019b0000-0000-7000-8000-00000000000a'

const owner: AdminState = { isActive: true, roleId: null }
const manager: AdminState = { isActive: true, roleId }

const codeOf = (action: () => void) => {
  try {
    action()
  } catch (error) {
    if (error instanceof ApiError) return error.code
    throw error
  }
  return undefined
}
const change = (targetId: string, before: AdminState, after: AdminState, otherOwners = 1) =>
  codeOf(() => checkAdminChange({ actorId: me, targetId, before, after, otherOwners }))

describe('changing an admin', () => {
  it('lets an admin change someone else', () => {
    expect(change(other, owner, manager)).toBeUndefined()
    expect(change(other, owner, { ...owner, isActive: false })).toBeUndefined()
    expect(change(other, manager, owner)).toBeUndefined()
  })

  it('does not let an admin switch themself off', () => {
    expect(change(me, owner, { ...owner, isActive: false })).toBe('OWN_ACCOUNT')
  })

  it('does not let an admin change their own role', () => {
    expect(change(me, owner, manager)).toBe('OWN_ACCOUNT')
    expect(change(me, manager, owner)).toBe('OWN_ACCOUNT')
  })

  it('lets an admin change their own name', () => {
    expect(change(me, owner, owner, 0)).toBeUndefined()
  })

  it('keeps the last Owner', () => {
    expect(change(other, owner, manager, 0)).toBe('LAST_OWNER')
    expect(change(other, owner, { ...owner, isActive: false }, 0)).toBe('LAST_OWNER')
  })

  it('does not count a change that takes no Owner away', () => {
    expect(change(other, manager, { ...manager, isActive: false }, 0)).toBeUndefined()
    expect(change(other, { ...owner, isActive: false }, { ...manager, isActive: false }, 0)).toBeUndefined()
    expect(change(other, manager, owner, 0)).toBeUndefined()
  })
})

describe('what a role allows', () => {
  const access = accessFrom({
    id: roleId,
    name: 'Food orders',
    isActive: true,
    permissions: [
      { module: 'food', groups: ['Orders', 'Customers'] },
      { module: 'grocery', groups: '*' },
      { module: 'beauty', groups: [] },
    ],
  })

  it('opens everything without a role', () => {
    const everything = accessFrom(null)
    expect(everything.unrestricted).toBe(true)
    expect(allowsModule(everything, 'food')).toBe(true)
    expect(allowsGroup(everything, 'laundry', 'Anything')).toBe(true)
  })

  it('opens only the modules of the role', () => {
    expect(allowsModule(access, 'food')).toBe(true)
    expect(allowsModule(access, 'grocery')).toBe(true)
    expect(allowsModule(access, 'mobility')).toBe(false)
  })

  it('does not open a module that has no group', () => {
    expect(allowsModule(access, 'beauty')).toBe(false)
  })

  it('opens only the groups of the role', () => {
    expect(allowsGroup(access, 'food', 'Orders')).toBe(true)
    expect(allowsGroup(access, 'food', 'Reports & Analytics')).toBe(false)
    expect(allowsGroup(access, 'mobility', 'Orders')).toBe(false)
  })

  it('opens every group of a whole module', () => {
    expect(allowsGroup(access, 'grocery', 'Orders')).toBe(true)
    expect(allowsGroup(access, 'grocery', 'A group added later')).toBe(true)
  })

  it('opens nothing when the role is switched off', () => {
    const off = accessFrom({ id: roleId, name: 'Old', isActive: false, permissions: [{ module: 'food', groups: '*' }] })
    expect(off.unrestricted).toBe(false)
    expect(allowsModule(off, 'food')).toBe(false)
  })

  it('opens nothing when the saved permissions cannot be read', () => {
    expect(readPermissions('*')).toEqual([])
    expect(readPermissions([{ module: 'food' }])).toEqual([])
    expect(allowsModule(accessFrom({ id: roleId, name: 'Broken', isActive: true, permissions: null }), 'food')).toBe(false)
  })
})

describe('the permissions of a role', () => {
  it('lose repeated groups and modules without a group', () => {
    expect(
      cleanPermissions([
        { module: 'food', groups: ['Orders', 'Orders', 'Customers'] },
        { module: 'grocery', groups: [] },
        { module: 'laundry', groups: '*' },
      ])
    ).toEqual([
      { module: 'food', groups: ['Orders', 'Customers'] },
      { module: 'laundry', groups: '*' },
    ])
  })

  it('refuse a module that does not exist', () => {
    expect(() => cleanPermissions([{ module: 'casino', groups: '*' }])).toThrowError(ApiError)
  })
})

describe('the name of a role', () => {
  it('cannot be the built-in one', () => {
    for (const name of ['Owner', ' owner ', 'OWNER']) expect(() => checkRoleName(name)).toThrowError(ApiError)
    expect(() => checkRoleName('Shop owner')).not.toThrow()
  })
})

describe('staff contracts', () => {
  const admin = { name: 'Asha Rao', email: '  Asha@Example.COM ', password: 'long-enough-1', roleId: null }

  it('trim and lower-case the email', () => {
    expect(createStaffAdminSchema.parse(admin).email).toBe('asha@example.com')
  })

  it('need a password of at least 10 characters', () => {
    expect(createStaffAdminSchema.safeParse({ ...admin, password: 'too-short' }).success).toBe(false)
    expect(resetStaffPasswordSchema.safeParse({ password: '123456789' }).success).toBe(false)
    expect(resetStaffPasswordSchema.safeParse({ password: '1234567890' }).success).toBe(true)
  })

  it('need the role to be said, also when it is none', () => {
    expect(createStaffAdminSchema.safeParse({ ...admin, roleId: undefined }).success).toBe(false)
    expect(createStaffAdminSchema.safeParse({ ...admin, roleId }).success).toBe(true)
  })

  it('refuse an empty change', () => {
    expect(updateStaffAdminSchema.safeParse({}).success).toBe(false)
    expect(updateStaffAdminSchema.safeParse({ roleId: null }).success).toBe(true)
  })

  it('refuse a module listed twice', () => {
    const twice = [
      { module: 'food', groups: ['Orders'] },
      { module: 'food', groups: '*' },
    ]
    expect(createStaffRoleSchema.safeParse({ name: 'Food', permissions: twice }).success).toBe(false)
    expect(createStaffRoleSchema.parse({ name: 'Food', permissions: [twice[0]] })).toMatchObject({
      description: '',
      isActive: true,
    })
  })
})
