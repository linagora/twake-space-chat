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
  label: string
  fullName: string
  avatar: ReactNode
  removeLabel: string
}

export function PickedStrip({
  items,
  onRemove,
  testId
}: {
  items: readonly PickedItem[]
  onRemove: (id: string, event: MouseEvent) => void
  testId: string
}): ReactElement {
  const ref = useRef<HTMLUListElement>(null)
  const previous = useRef(0)
  useEffect(() => {
    const strip = ref.current
    if (strip && items.length > previous.current)
      strip.scrollLeft = strip.scrollWidth
    previous.current = items.length
  }, [items.length])
  return (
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
