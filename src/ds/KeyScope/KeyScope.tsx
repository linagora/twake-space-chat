// Local design system: a part of the page that listens to the keyboard
// without a box of its own.
import {
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * Gives `children` one `onKeyDown`, for the keys pressed anywhere inside
 * them. Drawn with `display: contents`: it has no box, so the children are
 * laid out by the parent as if it were not there (a flex column keeps its
 * rows). Not a control: it only hears keys that bubble from the controls
 * inside.
 *
 * Used by: ThreadPanel (the thread expanded into the middle column)
 */
export function KeyScope({
  onKeyDown,
  children,
  'data-thread-id': threadId
}: {
  onKeyDown: KeyboardEventHandler<HTMLElement>
  children: ReactNode
  /** The thread it shows: the key that closes a thread finds the one
   *  holding the keyboard by it (useRoomsScreenKeys). */
  'data-thread-id'?: string
}): ReactElement {
  return (
    <Box
      sx={{ display: 'contents' }}
      onKeyDown={onKeyDown}
      data-thread-id={threadId}
    >
      {children}
    </Box>
  )
}
