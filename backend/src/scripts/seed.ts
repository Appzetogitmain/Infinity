import modules from '@contracts/modules.json'
import { db } from '../config/database'

/** Adds the phase 1 modules as top-level categories. Safe to run again. */
for (const [sortOrder, { id, name }] of modules.entries()) {
  await db.category.upsert({
    where: { slug: id },
    create: { slug: id, name, module: id, sortOrder },
    update: {}, // keep changes made in the admin panel
  })
}
console.log(`Seeded ${modules.length} modules`)
await db.$disconnect()
