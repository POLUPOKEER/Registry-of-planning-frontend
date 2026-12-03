import { createContext } from 'react'
import type { RegistryOptions } from './api'

export const RegistrySettings = createContext<RegistryOptions>({})
