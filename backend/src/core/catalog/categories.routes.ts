import { Router } from 'express'
import { z } from 'zod'
import { createCategorySchema, updateCategorySchema } from '@contracts/admin'
import { db } from '../../config/database'
import { Prisma } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'

const idSchema = z.object({ id: z.uuid() })
const fields = {
  id: true,
  slug: true,
  name: true,
  module: true,
  parentId: true,
  isActive: true,
  sortOrder: true,
} as const

/** Category management for the admin panel. Mount behind the admin session check. */
export const categoryRoutes = Router()
  .get('/', async (_req, res) => {
    const data = await db.category.findMany({
      select: fields,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })
    res.json({ success: true, data })
  })
  .post('/', async (req, res) => {
    const { name, slug, parentId } = parse(createCategorySchema, req.body)
    const parent = parentId ? await db.category.findUnique({ where: { id: parentId } }) : null
    if (parentId && !parent) throw ApiError.validation({ parentId: 'This category does not exist.' })

    const sortOrder = await db.category.count() // new categories go to the end
    const data = await db.category
      // A subcategory belongs to its parent's module. A new top-level category is its own.
      .create({
        data: { name, slug, parentId, sortOrder, module: parent?.module ?? slug },
        select: fields,
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw ApiError.validation({ slug: 'This slug is already used.' })
        }
        throw error
      })
    await recordAudit(staffOf(res).id, 'category.create', 'category', data.id, { name, slug })
    res.status(201).json({ success: true, data })
  })
  .patch('/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const changes = parse(updateCategorySchema, req.body)
    if (!(await db.category.findUnique({ where: { id } }))) throw ApiError.notFound('Category')

    const data = await db.category.update({ where: { id }, data: changes, select: fields })
    await recordAudit(staffOf(res).id, 'category.update', 'category', id, changes)
    res.json({ success: true, data })
  })
