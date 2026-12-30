import { createContext, useContext, useEffect } from 'react'

export const ThemedPage = createContext<{ isDark: boolean; setThemed: (isThemed: boolean) => void }>({ isDark: false, setThemed: () => {} })

/**
 * For a page with a white and a dark look: the header shows the button that switches them while it is open.
 * Returns whether it is dark now, for what has to be drawn differently and not only coloured.
 */
export function useThemedPage() {
  const { isDark, setThemed } = useContext(ThemedPage)
  useEffect(() => {
    setThemed(true)
    return () => setThemed(false)
  }, [setThemed])
  return isDark
}
