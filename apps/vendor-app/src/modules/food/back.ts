import { useContext, useEffect } from 'react'
import { BackHandler } from 'react-native'
import { Shown } from '../../ui'

/**
 * The phone's back button does `onBack` while one is given and the page is on screen.
 * Give a stable function (useCallback): the listener added last answers first, so one that is added again
 * on every draw would get ahead of a sheet that opened after it.
 */
export function useBack(onBack: (() => void) | undefined) {
  const isShown = useContext(Shown)
  useEffect(() => {
    if (!onBack || !isShown) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack, isShown])
}
