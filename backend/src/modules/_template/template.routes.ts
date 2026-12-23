import { Router } from 'express'
import * as controller from './template.controller'

export const templateRoutes = Router()
  .post('/orders', controller.create)
  .get('/orders/:id', controller.get)
  .post('/orders/:id/status', controller.changeStatus)
