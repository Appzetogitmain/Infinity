import type { ModuleDefinition } from '@/core/module'
import { isProduction } from '@/config/env'
import { templateModule } from './_template/template.module'
import { foodModule } from './food/food.module'
import { fitnessModule } from './fitness/fitness.module'
import { groceryModule } from './grocery/grocery.module'
import { mobilityModule } from './mobility/mobility.module'

/** Add each new module here. Its routes appear under /api/v1/<id>. */
export const modules: ModuleDefinition[] = [
  foodModule,
  fitnessModule,
  groceryModule,
  mobilityModule,
  // The template has no login check, so it never runs in production.
  ...(isProduction ? [] : [templateModule]),
]
