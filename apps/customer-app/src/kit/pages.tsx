import { Fragment, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, Keyboard, StyleSheet, View } from 'react-native'
import { Page } from './parts'

/** The pages a module has opened, the newest last. */
export function usePages<Route>() {
  const [pages, setPages] = useState<Route[]>([])
  const actions = useMemo(() => {
    // Closes the keyboard too: Android would give it to a field of the page that shows next.
    const show = (change: (now: Route[]) => Route[]) => {
      Keyboard.dismiss()
      setPages(change)
    }
    return {
      open: (page: Route) => show((now) => [...now, page]),
      back: () => show((now) => now.slice(0, -1)),
      /** Back to the first page of the module. */
      home: () => show(() => []),
      /** Shows this page with only the first page of the module behind it. */
      reset: (page: Route) => show(() => [page]),
    }
  }, [])
  return { ...actions, pages }
}

/** The first page with the opened ones on top. Pages below stay as they were left. */
export function Stack<Route extends { name: string; id?: string }>({
  pages,
  back,
  onClose,
  first,
  show,
}: {
  pages: Route[]
  back: () => void
  onClose: () => void
  first: (isInFront: boolean) => ReactNode
  show: (page: Route, isInFront: boolean) => ReactNode
}) {
  const depth = pages.length

  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      if (depth) back()
      else onClose()
      return true
    })
    return () => button.remove()
  }, [depth, back, onClose])

  return (
    <Fragment>
      <View aria-hidden={depth > 0} style={styles.fill}>
        {first(depth === 0)}
      </View>
      {pages.map((page, i) => (
        <Page key={`${i}-${page.name}-${page.id ?? ''}`}>
          <View aria-hidden={i < depth - 1} style={styles.fill}>
            {show(page, i === depth - 1)}
          </View>
        </Page>
      ))}
    </Fragment>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
