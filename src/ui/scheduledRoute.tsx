import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { ScheduledMessagesView } from './lazyPanels'

/** In the address while the scheduled messages of the room show. */
const PARAM = 'scheduled'

/**
 * The scheduled messages of the room in place of its conversation (#1185),
 * while the address says `?scheduled`: the Back of the browser returns to
 * the conversation, as the button of the view does, and a reload keeps the
 * view. Null otherwise. The address is the state (React Router), no copy.
 * The view has its own chunk (`lazyPanels`), out of the first page.
 *
 * Used by: RoomsScreen (`inPlaceOfChat`).
 */
export function useScheduledView(roomId: string): ReactElement | null {
  const [searchParams, setSearchParams] = useSearchParams()
  if (!searchParams.has(PARAM)) return null
  return (
    <ScheduledMessagesView
      // Another room: another view, its title focused again
      key={roomId}
      roomId={roomId}
      onBack={() => {
        setSearchParams(next => {
          next.delete(PARAM)
          return next
        })
      }}
    />
  )
}

/**
 * Opens the scheduled messages of the room on screen: adds `?scheduled`.
 *
 * Used by: ChatPaneFooter (the clock of the composer).
 */
export function useOpenScheduled(): () => void {
  const [, setSearchParams] = useSearchParams()
  return () => {
    setSearchParams(next => {
      next.set(PARAM, '1')
      return next
    })
  }
}
