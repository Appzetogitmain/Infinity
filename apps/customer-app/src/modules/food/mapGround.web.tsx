import { useEffect, useRef } from 'react'
import type { ComponentRef } from 'react'
import { View } from 'react-native'

/** What is used of the page here. The app itself knows no browser. */
type Wheel = { preventDefault: () => void }
type Box = {
  addEventListener: (name: 'wheel', listener: (event: Wheel) => void, options: { passive: boolean }) => void
  removeEventListener: (name: 'wheel', listener: (event: Wheel) => void) => void
}

/**
 * Only in the browser preview: its stand-in for the map always shows coloured pictures, so this lies between them
 * and the pins and takes the colour out. It also keeps the wheel of a mouse on the map from moving the page.
 */
export function MapGround() {
  const ground = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => {
    const map = (ground.current as unknown as { parentElement: Box }).parentElement
    const stop = (event: Wheel) => event.preventDefault()
    map.addEventListener('wheel', stop, { passive: false })
    return () => map.removeEventListener('wheel', stop)
  }, [])
  return (
    <>
      <View ref={ground} style={{ backgroundColor: '#808080', inset: 0, mixBlendMode: 'saturation', pointerEvents: 'none', position: 'absolute' }} />
      <View style={{ backgroundColor: '#EEF0F299', inset: 0, pointerEvents: 'none', position: 'absolute' }} />
    </>
  )
}
