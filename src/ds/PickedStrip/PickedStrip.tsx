// Local design system: the people picked in a list, as one line of avatars
// with a first name under each and a small cross to take one out. It scrolls
// sideways, never wraps; the newest is at the end and scrolled into view.
// Not a twake-mui Chip: a chip is a pill, with no avatar over a caption.
// Candidate for twake-ui.
import {
  useEffect,
  useRef,
  type MouseEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Collapse, Tooltip, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

export interface PickedItem {
  id: string
  /** Shown under the avatar, short: a first name. */
  label: string
  /** The whole name, in the tooltip of the item. */
  fullName: string
  avatar: ReactNode
  /** Name of the cross (« Remove Ann »). */
  removeLabel: string
}

export function PickedStrip({
  items,
  onRemove,
  testId
}: {
  items: readonly PickedItem[]
  onRemove: (id: string, event: MouseEvent) => void
  /** Of the list; each item is `<testId>-person`, each cross `<testId>-remove`. */
  testId: string
}): ReactElement {
  const ref = useRef<HTMLUListElement>(null)
  const previous = useRef(0)
  // Only a new pick scrolls to the end: a removal keeps the place
  useEffect(() => {
    const strip = ref.current
    if (strip && items.length > previous.current)
      strip.scrollLeft = strip.scrollWidth
    previous.current = items.length
  }, [items.length])
  return (
    // The first pick opens the strip instead of pushing the list down
    <Collapse in={items.length > 0} unmountOnExit>
      <Box
        component="ul"
        ref={ref}
        data-testid={testId}
        sx={{
          display: 'flex',
          gap: 1.5,
          listStyle: 'none',
          m: 0,
          px: 2,
          pt: 1,
          pb: 0.5,
          overflowX: 'auto'
        }}
      >
        {items.map(item => (
          <Box
            component="li"
            key={item.id}
            data-testid={`${testId}-person`}
            sx={{
              position: 'relative',
              flex: 'none',
              width: 56,
              textAlign: 'center'
            }}
          >
            <Tooltip title={item.fullName}>
              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                  {item.avatar}
                </Box>
                <Typography variant="caption" noWrap component="p">
                  {item.label}
                </Typography>
              </Box>
            </Tooltip>
            {/* The box is placed, not the button: IconAction keeps its
                button in a positioned span, which would take the place and
                drop the cross under the name, cut by the strip (#935, Dxxx) */}
            <Box sx={{ position: 'absolute', top: -4, right: 0 }}>
              <IconAction
                label={item.removeLabel}
                data-testid={`${testId}-remove`}
                onClick={event => {
                  onRemove(item.id, event)
                }}
                sx={theme => ({
                  width: 24,
                  height: 24,
                  p: 0,
                  bgcolor: theme.vars.palette.background.paper,
                  border: 1,
                  borderColor: theme.vars.palette.divider,
                  '&:hover': { bgcolor: theme.vars.palette.action.hover }
                })}
              >
                <Icon icon={Cross} size={14} />
              </IconAction>
            </Box>
          </Box>
        ))}
      </Box>
    </Collapse>
  )
}
