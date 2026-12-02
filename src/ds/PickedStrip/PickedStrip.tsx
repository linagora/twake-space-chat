// Local design system: the people picked in a list, as one line of pills
// (avatar, first name, cross) that scrolls sideways, never wraps; the newest
// is at the end and scrolled into view. A pill is one button that removes
// its person. Candidate for twake-ui.
import {
  useEffect,
  useRef,
  type MouseEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Chip, Collapse, Tooltip } from '@linagora/twake-mui'

import { UNFOLD } from '../motion'
import { noBarOnPhone } from '../noBarOnPhone'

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
    <Collapse in={items.length > 0} {...UNFOLD} unmountOnExit>
      <Box
        component="ul"
        ref={ref}
        data-testid={testId}
        sx={[
          {
            display: 'flex',
            gap: 1,
            listStyle: 'none',
            m: 0,
            // The strip is as wide as its parent and holds the 16 px itself:
            // it scrolls edge to edge, the last pill 16 px from the end
            py: 0,
            px: 2,
            overflowX: 'auto'
          },
          noBarOnPhone
        ]}
      >
        {items.map(item => (
          <Box
            component="li"
            key={item.id}
            data-testid={`${testId}-person`}
            sx={{ flex: 'none' }}
          >
            <Tooltip title={item.fullName}>
              <Chip
                data-testid={`${testId}-remove`}
                aria-label={item.removeLabel}
                avatar={item.avatar as ReactElement | undefined}
                label={item.label}
                deleteIcon={<Icon icon={Cross} size={14} />}
                onClick={(event: MouseEvent) => {
                  onRemove(item.id, event)
                }}
                onDelete={(event: MouseEvent) => {
                  onRemove(item.id, event)
                }}
              />
            </Tooltip>
          </Box>
        ))}
      </Box>
    </Collapse>
  )
}
