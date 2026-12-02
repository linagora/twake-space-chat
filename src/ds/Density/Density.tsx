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
const ShortContext = createContext(false)

/** A wide screen that is not tall, with a mouse: messages take less height. */
const SHORT_QUERY =
  '(min-width: 769px) and (max-height: 700px) and (pointer: fine)'

/**
 * True on a short screen (a laptop with the window not tall), under the
 * provider. Read once for the whole tree: one media query listener here,
 * never one per message.
 */
export function useShort(): boolean {
  return useContext(ShortContext)
}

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
  const isShort = useMediaQuery(SHORT_QUERY)
  return (
    <DensityContext.Provider value={compact && !isNarrow}>
      <ShortContext.Provider value={isShort}>{children}</ShortContext.Provider>
    </DensityContext.Provider>
  )
}
