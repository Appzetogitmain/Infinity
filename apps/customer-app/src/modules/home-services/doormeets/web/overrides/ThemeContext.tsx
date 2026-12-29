import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

const light = { effectiveTheme: 'light', isDark: false, setThemeMode: () => {}, theme: 'light', themeMode: 'light', toggleTheme: () => {} }
const Context = createContext(light)
export const ThemeProvider = ({ children }: { children: ReactNode }) => <Context.Provider value={light}>{children}</Context.Provider>
export const useTheme = () => useContext(Context)
export default Context
