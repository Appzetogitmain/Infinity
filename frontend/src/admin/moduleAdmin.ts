import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

/**
 * One page of a module's admin. Lists are written as "A;B;C". The page is drawn from these;
 * it shows no data until
 * the page has a `Content` that is connected to the module's backend.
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
  /** The connected page. The lists above are then not used. */
  Content?: ComponentType
  /** The page draws its own heading. */
  noHeading?: boolean
  /** The page fills the whole space and draws its own background, without the white frame. */
  bare?: boolean
}

/** `listed`: its own sidebar heading with the pages under it, not a button that opens them. */
/** `heading`: with `listGroups`, this group stays a button that opens its pages, under this heading. */
export type ModuleGroup = { label: string; icon: LucideIcon; pages: ModulePageSpec[]; listed?: boolean; heading?: string }

export type ModuleAdmin = {
  id: string
  links: (ModulePageSpec & { icon: LucideIcon })[]
  groups: ModuleGroup[]
  /** Sidebar headings, each with the labels of the links and groups under it. "" is no heading. */
  headings?: [heading: string, labels: string[]][]
  /** Without headings: each group is a heading with its pages listed, not a button that opens them. */
  listGroups?: boolean
}
