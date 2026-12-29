import type { ModuleDefinition } from '@/core/module'
import { isProduction } from '@/config/env'
import { templateModule } from './_template/template.module'
import { b2bModule } from './b2b/b2b.module'
import { beautyModule } from './beauty/beauty.module'
import { foodModule } from './food/food.module'
import { fitnessModule } from './fitness/fitness.module'
import { groceryModule } from './grocery/grocery.module'
import { healthcareModule } from './healthcare/healthcare.module'
import { homeServicesModule } from './home-services/home-services.module'
import { laundryModule } from './laundry/laundry.module'
import { mobilityModule } from './mobility/mobility.module'
import { petCareModule } from './pet-care/pet-care.module'
import { warehousingModule } from './warehousing/warehousing.module'

/** Add each new module here. Its routes appear under /api/v1/<id>. */
export const modules: ModuleDefinition[] = [
  foodModule,
  fitnessModule,
  groceryModule,
  healthcareModule,
  homeServicesModule,
  laundryModule,
  mobilityModule,
  b2bModule,
  beautyModule,
  petCareModule,
  warehousingModule,
  // The template has no login check, so it never runs in production.
  ...(isProduction ? [] : [templateModule]),
]
