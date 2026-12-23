import type { LucideIcon } from 'lucide-react'

export type MenuItem = { to: string; label: string; icon: LucideIcon }
export type MenuGroup = { section?: string; items: MenuItem[] }

/** The sidebar and the header search both read the menu through this. */
export function searchMenu(menu: MenuGroup[], query: string) {
  const text = query.trim().toLowerCase()
  return menu
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        `${group.section ?? ''} ${item.label}`.toLowerCase().includes(text)
      ),
    }))
    .filter((group) => group.items.length)
}
