import { createContext } from 'react'
import type { User } from '../../auth'

/** The logged-in customer, for the pages of this module that show the name. */
export const CustomerContext = createContext<User | undefined>(undefined)
