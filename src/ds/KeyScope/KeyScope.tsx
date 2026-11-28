// Local design system: a part of the page that listens to the keyboard
// without a box of its own.
import {
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * Gives `children` one `onKeyDown`, for the keys pressed anywhere inside
 * them. Drawn with `display: contents`: it has no box, so the children are
 * laid out by the parent as if it were not there (a flex column keeps its
 * rows). Not a control: it only hears keys that bubble from the controls
 * inside.
 *
 * Used by: ThreadPanel (the thread expanded into the middle column),
 * CallThreadBand (the thread opened beside a call, #962)
 */
export function KeyScope({
  onKeyDown,
  children,
  ref,
  'data-thread-id': threadId
}: {
  onKeyDown: KeyboardEventHandler<HTMLElement>
  children: ReactNode
  /** The element, to find a control inside it (CallThreadBand). */
  ref?: Ref<HTMLElement>
  /** The thread it shows: the key that closes a thread finds the one
   *  holding the keyboard by it (useRoomsScreenKeys). */
  'data-thread-id'?: string
}): ReactElement {
  return (
    <Box
      sx={{ display: 'contents' }}
      ref={ref}
      onKeyDown={onKeyDown}
      data-thread-id={threadId}
    >
      {children}
    </Box>
  )
}
