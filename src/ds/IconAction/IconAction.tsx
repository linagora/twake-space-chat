// Local design system: a button drawn as an icon, named by a tooltip that
// shows on hover and on keyboard focus, stays while the pointer is over it
// and closes on Escape (WCAG 1.4.13), where the native `title` shows on
// hover only. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  Box,
  IconButton,
  Tooltip,
  useTheme,
  type IconButtonProps
} from '@linagora/twake-mui'

import { UnreadBadge } from '../RoomRow/RoomRow'

export type IconActionProps = Omit<IconButtonProps, 'title'> & {
  /** The name of the button, read by screen readers. */
  label: string
  /** What the tooltip says, when shorter than `label`. */
  tooltip?: string
  /** A link drawn as an icon (the button renders an `a`). */
  href?: string
  /** Where the link opens (`_blank` for another app). */
  target?: string
  rel?: string
  /** A red count on the corner (the mentions of the bell); none at 0. */
  badge?: { count: number; label: string }
}

export function IconAction({
  label,
  tooltip,
  badge,
  ...props
}: IconActionProps): ReactElement {
  // CSS variables: the ring follows the light or dark scheme
  const palette = useTheme().vars.palette
  return (
    <Tooltip
      title={tooltip ?? label}
      // The button has its name: the tip describes, it does not name the
      // box around it
      describeChild
      // A tip left by a focus goes with its button: a message menu closed
      // with Escape gives the focus back to a button that then hides
      slotProps={{
        popper: {
          sx: {
            '&[data-popper-reference-hidden]': {
              visibility: 'hidden',
              pointerEvents: 'none'
            }
          }
        }
      }}
    >
      {/* Always in a box: a disabled button gets no pointer event, and a
          box added only then would make a new button and lose the focus */}
      <Box
        component="span"
        // Positioned only for the badge: a caller placing the button in
        // absolute through `sx` places it against its own box (#935, D507)
        sx={{
          display: 'inline-flex',
          position: badge ? 'relative' : undefined
        }}
      >
        <IconButton aria-label={label} {...props} />
        {badge && badge.count > 0 ? (
          <Box
            component="span"
            // Beside the icon, not over it, as on the Chat tab of BottomNav:
            // its left edge on the drawn right edge of the icon. Past the
            // 8 px padding of a small IconButton of twake-mui and the 20 px
            // icon box, minus 2 px: the bell (its only caller with a badge)
            // has a 14x16 viewBox, so its drawing is 16 px wide, centred,
            // and leaves 2 px blank on each side of the box. A 2 px ring of
            // the page around the pill parts it from the icon; `flex` makes
            // the span as tall as the pill, the radius is the pill's.
            sx={{
              position: 'absolute',
              top: -2,
              left: 8 + 20 - 2,
              pointerEvents: 'none',
              display: 'flex',
              borderRadius: 8,
              boxShadow: `0 0 0 2px ${palette.background.paper}`
            }}
          >
            {/* Red: what the bell counts targets the user */}
            <UnreadBadge
              count={badge.count}
              hasMention={false}
              isAlert
              label={badge.label}
            />
          </Box>
        ) : null}
      </Box>
    </Tooltip>
  )
}
