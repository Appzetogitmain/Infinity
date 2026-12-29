import { icons, TabBar } from './look'
import { useLaundry } from './store'
import type { Route } from './store'

const tabs = [
  { icon: icons.house, key: 'home', label: 'Home' }, { icon: icons.receipt, key: 'orders', label: 'Orders' }, { icon: icons.calendar, key: 'plans', label: 'Subscriptions' }, { icon: icons.person, key: 'account', label: 'Account' },
]

/** How much of the page the bar covers, without the edge of the phone. 0 when there is no bar. */
export function useBarHeight() {
  const { pages } = useLaundry()
  return isMain(pages) ? 62 : 0
}
const isMain = (pages: readonly Route[]) => pages.length === 0 || (pages.length === 1 && tabs.some(({ key }) => key === pages[0]?.name))

/** The four main pages. Steps of a booking have the whole screen. */
export function NavBar() {
  const { home, pages, reset } = useLaundry()
  const name = pages[0]?.name ?? 'home'
  if (!isMain(pages)) return null
  return <TabBar active={name} isFull onPress={(key) => (key === 'home' ? home() : key === 'orders' || key === 'plans' || key === 'account' ? reset({ name: key }) : undefined)} tabs={tabs} />
}
