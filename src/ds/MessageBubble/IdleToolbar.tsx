// Local design system: the place of the hover toolbar of a message that is not
// engaged with, empty and of the size of what it will hold.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

/** The width and height of one small icon button of the toolbar, in px. */
const BUTTON_PX = 32

/**
 * An empty box as wide as `count` buttons of the toolbar and as high as one,
 * so that the bubble does not move when the toolbar replaces it.
 *
 * Used by: MessageItem, as the `idleToolbar` of MessageBubble.
 */
export function IdleToolbar({ count }: { count: number }): ReactElement {
  return <Box sx={{ width: count * BUTTON_PX, height: BUTTON_PX }} />
}
