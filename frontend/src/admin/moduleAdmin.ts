import type { LucideIcon } from 'lucide-react'

/**
 * One page of a module's admin. Lists are written as "A;B;C". The page is drawn from these;
 * it shows no data until the module's backend exists.
 */
export type ModulePageSpec = {
  /** Under /admin/modules/<id>/. */
  slug: string
  label: string
  cards?: string
  tabs?: string
  columns?: string
  fields?: string
  /** Label of the main button. */
  action?: string
}

export type ModuleGroup = { label: string; icon: LucideIcon; pages: ModulePageSpec[] }

export type ModuleAdmin = { id: string; links: (ModulePageSpec & { icon: LucideIcon })[]; groups: ModuleGroup[] }
