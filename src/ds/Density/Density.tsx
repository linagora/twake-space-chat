// Local design system: the display density (D261). One context read by
// the ds components: with `compact` every inner padding shrinks, from tablet
// width up (a phone keeps the size of a finger). Dialogs keep their spacing:
// none holds a component that reads it; one that does wraps its content in
// `<DensityProvider compact={false}>`.
import {
  createContext,
  useContext,
  type ReactElement,
  type ReactNode
} from 'react'

import { useMediaQuery, useTheme } from '@linagora/twake-mui'

const DensityContext = createContext(false)

/** True in the compact view, on a screen wide enough for it. */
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
  return (
    <DensityContext.Provider value={compact && !isNarrow}>
      {children}
    </DensityContext.Provider>
  )
}
