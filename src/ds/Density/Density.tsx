import {
  createContext,
  useContext,
  type ReactElement,
  type ReactNode
} from 'react'

import { useMediaQuery, useTheme } from '@linagora/twake-mui'

const DensityContext = createContext(false)
const ShortContext = createContext(false)

const SHORT_QUERY =
  '(min-width: 769px) and (max-height: 700px) and (pointer: fine)'

export function useShort(): boolean {
  return useContext(ShortContext)
}

export function useDense(): boolean {
  return useContext(DensityContext)
}

export function DensityProvider({
  compact,
  children
}: {
  compact: boolean
  children: ReactNode
}): ReactElement {
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const isShort = useMediaQuery(SHORT_QUERY)
  return (
    <DensityContext.Provider value={compact && !isNarrow}>
      <ShortContext.Provider value={isShort}>{children}</ShortContext.Provider>
    </DensityContext.Provider>
  )
}
