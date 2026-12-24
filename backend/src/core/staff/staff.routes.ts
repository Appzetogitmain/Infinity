import { Router } from 'express'
import { z } from 'zod'
import {
  createStaffAdminSchema,
  createStaffRoleSchema,
  resetStaffPasswordSchema,
  updateStaffAdminSchema,
  updateStaffRoleSchema,
} from '@contracts/staff'
import { parse } from '../../utils/parse'
import { requireStaff, staffOf } from '../auth/auth.routes'
import { requireOwner } from './staff.access'
import * as staff from './staff.service'

const idSchema = z.object({ id: z.uuid() })

/**
 * Mounted at /api/v1/admin/staff. Every signed-in admin may ask what they can open;
 * everything else is for Owners (see `requireOwner`).
 */
export const staffRoutes = Router()
  .use(requireStaff('admin'))
  .get('/me/access', async (_req, res) => {
    res.json({ success: true, data: await staff.accessOf(staffOf(res).id) })
  })
  .use(requireOwner)
  .get('/admins', async (_req, res) => {
    res.json({ success: true, data: await staff.listAdmins() })
  })
  .post('/admins', async (req, res) => {
    const data = await staff.createAdmin(staffOf(res), parse(createStaffAdminSchema, req.body))
    res.status(201).json({ success: true, data })
  })
  .put('/admins/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    res.json({ success: true, data: await staff.updateAdmin(staffOf(res), id, parse(updateStaffAdminSchema, req.body)) })
  })
  .put('/admins/:id/password', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const { password } = parse(resetStaffPasswordSchema, req.body)
    res.json({ success: true, data: await staff.resetPassword(staffOf(res), id, password) })
  })
  .get('/roles', async (_req, res) => {
    res.json({ success: true, data: await staff.listRoles() })
  })
  .post('/roles', async (req, res) => {
    const data = await staff.createRole(staffOf(res), parse(createStaffRoleSchema, req.body))
    res.status(201).json({ success: true, data })
  })
  .put('/roles/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    res.json({ success: true, data: await staff.updateRole(staffOf(res), id, parse(updateStaffRoleSchema, req.body)) })
  })
  .delete('/roles/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    await staff.deleteRole(staffOf(res), id)
    res.json({ success: true, data: null })
  })
