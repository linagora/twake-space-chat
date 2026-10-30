// Local design system: a button drawn as an icon, named by a tooltip that
// shows on hover and on keyboard focus, stays while the pointer is over it
// and closes on Escape (WCAG 1.4.13), where the native `title` shows on
// hover only. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  Box,
  IconButton,
  Tooltip,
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
        // absolute through `sx` places it against its own box (#935, Dxxx)
        sx={{
          display: 'inline-flex',
          position: badge ? 'relative' : undefined
        }}
      >
        <IconButton aria-label={label} {...props} />
        {badge && badge.count > 0 ? (
          <Box
            component="span"
            sx={{
              position: 'absolute',
              top: -2,
              left: 18,
              pointerEvents: 'none'
            }}
          >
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
