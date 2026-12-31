/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import { Keyboard } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import type { Tab } from '../../../../../../../../kit/look'
import { icons } from '../../../../../../../../kit/parts'
import { TabBar } from '../../../../../../look'
import { Overlay } from '../../../../../web/host'
import { HOME } from '../../../../../web/navigate'
import { useLocation, useNavigate } from '../../../../../web/router'
import { useCart } from '../../../../context/CartContext'

const calendar = require('../../../../../../images/calendar.png') as number

const BOOKINGS = '/user/my-bookings'
const CART = '/user/cart'
const ACCOUNT = '/user/account'
/** The page already ends above the buttons of the phone. */
const noInsets = { bottom: 0, left: 0, right: 0, top: 0 }

export default function BottomNav() {
  const go = useNavigate()
  const active = (useLocation() as { pathname: string }).pathname
  const { cartCount } = useCart() as { cartCount: number }
  const [isTyping, setTyping] = useState(false)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  if (isTyping) return null
  const tabs: Tab[] = [
    { icon: icons.house, key: HOME, label: 'Home' },
    { icon: calendar, key: BOOKINGS, label: 'Bookings' },
    { icon: icons.bag, key: CART, label: cartCount > 0 ? `Cart (${cartCount > 9 ? '9+' : cartCount})` : 'Cart' },
    { icon: icons.person, key: ACCOUNT, label: 'Profile' },
  ]
  // One tab takes the place of another, so Back always leads to the first page.
  const open = (path: string) => {
    if (path !== active) go(path, { replace: active !== HOME })
  }
  return (
    <Overlay z={40}>
      <SafeAreaInsetsContext.Provider value={noInsets}>
        <TabBar active={active} isFull onPress={open} tabs={tabs} />
      </SafeAreaInsetsContext.Provider>
    </Overlay>
  )
}
