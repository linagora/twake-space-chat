// Local design system: avatars side by side, each overlapping the last.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/** Also the `radius` of the faces the caller gives to `NameAvatar`. */
const SQUARE_RADIUS = '6px'

/**
 * Faces side by side, each over the one before it; decoration, hidden from
 * screen readers (the label beside them says who).
 *
 * Used by: SeenBy, MeetingCard, the Seen submenu of MessageItem, ThreadCard.
 *
 * @param isFlush - no margin at the start, to line up with what is above.
 * @param overlap - pixels each face covers of the one before (6 by default).
 * @param ringColor - a 2 px ring around each face, of the colour behind the
 *   stack: the overlap reads as a cut (Figma, the row of a thread).
 * @param slotTestId - test id of the place of each face.
 * @param isSquare - the ring is a rounded square, not a disc (the faces must
 *   be rounded by their caller: `PersonAvatar` `radius` of 6).
 */
export function AvatarStack({
  children,
  isFlush = false,
  overlap = 6,
  ringColor,
  slotTestId,
  isSquare = false
}: {
  children: readonly ReactNode[]
  isFlush?: boolean
  overlap?: number
  ringColor?: string
  slotTestId?: string
  isSquare?: boolean
}): ReactElement {
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', ml: isFlush ? 0 : 1 }}
      aria-hidden
    >
      {children.map((child, index) => (
        <Box
          key={index}
          component="span"
          data-testid={slotTestId}
          sx={{
            display: 'flex',
            ml: index === 0 ? 0 : `${String(-overlap)}px`,
            ...(ringColor && {
              borderRadius: isSquare ? SQUARE_RADIUS : '50%',
              boxShadow: `0 0 0 2px ${ringColor}`
            })
          }}
        >
          {child}
        </Box>
      ))}
    </Box>
  )
}
