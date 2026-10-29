// Local design system: the people picked in a list, as one line of avatars
// with a first name under each and a small cross to take one out. It scrolls
// sideways, never wraps; the newest is at the end and scrolled into view.
// Candidate for twake-ui.
import {
  useEffect,
  useRef,
  type MouseEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

export interface PickedItem {
  id: string
  /** Shown under the avatar, short: a first name. */
  label: string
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
  useEffect(() => {
    const strip = ref.current
    if (strip) strip.scrollLeft = strip.scrollWidth
  }, [items.length])
  return (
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
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>
            {item.avatar}
          </Box>
          <Typography variant="caption" noWrap component="p">
            {item.label}
          </Typography>
          <IconAction
            label={item.removeLabel}
            data-testid={`${testId}-remove`}
            onClick={event => {
              onRemove(item.id, event)
            }}
            sx={{
              position: 'absolute',
              top: -4,
              right: 0,
              width: 24,
              height: 24,
              p: 0,
              bgcolor: 'background.paper',
              border: 1,
              borderColor: 'divider',
              '&:hover': { bgcolor: 'action.hover' }
            }}
          >
            <Icon icon={Cross} size={14} />
          </IconAction>
        </Box>
      ))}
    </Box>
  )
}
