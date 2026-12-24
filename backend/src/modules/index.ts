import type { ModuleDefinition } from '@/core/module'
import { isProduction } from '@/config/env'
import { templateModule } from './_template/template.module'
import { foodModule } from './food/food.module'
import { groceryModule } from './grocery/grocery.module'

/** Add each new module here. Its routes appear under /api/v1/<id>. */
export const modules: ModuleDefinition[] = [
  foodModule,
  groceryModule,
  // The template has no login check, so it never runs in production.
  ...(isProduction ? [] : [templateModule]),
]
