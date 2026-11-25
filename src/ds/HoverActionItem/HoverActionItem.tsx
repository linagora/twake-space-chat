// Local design system: a list item whose action (an icon at its right)
// shows on its hover or keyboard focus only, as the menu of a room row: one
// per row would line the whole list with icons. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { ListItem } from '@linagora/twake-mui'

import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'

export interface HoverActionItemProps {
  action: ReactNode
  children: ReactNode
  'data-testid'?: string
}

export function HoverActionItem({
  action,
  children,
  'data-testid': testId
}: HoverActionItemProps): ReactElement {
  return (
    <ListItem
      disablePadding
      data-testid={testId}
      secondaryAction={action}
      sx={{
        // The row keeps its width: the action takes the place of what the
        // row marks `data-gives-way` (its time), only while it shows; the
        // padding of `ListRowButton`, which the secondary action would widen
        '& > .MuiListItemButton-root': { pr: 2 },
        // Opacity, not visibility: the action stays in the tab order
        '& .MuiListItemSecondaryAction-root': {
          opacity: 0,
          right: 8,
          // On the first line of the row, beside its title
          top: 2,
          transform: 'none'
        },
        '& .MuiListItemSecondaryAction-root:has(:focus-visible)': {
          opacity: 1
        },
        '&:has(.MuiListItemSecondaryAction-root > *):has(:focus-visible) [data-gives-way]':
          { visibility: 'hidden' },
        // Not on a touch screen: the first tap would only show it (iOS)
        [CAN_HOVER]: {
          '&:hover .MuiListItemSecondaryAction-root': { opacity: 1 },
          '&:has(.MuiListItemSecondaryAction-root > *):hover [data-gives-way]':
            { visibility: 'hidden' }
        },
        // No hover to reveal it: always shown, the title makes room for it
        [CANNOT_HOVER]: {
          '& .MuiListItemSecondaryAction-root': { opacity: 1 },
          '&:has(.MuiListItemSecondaryAction-root > *) > .MuiListItemButton-root':
            { pr: 5 }
        }
      }}
    >
      {children}
    </ListItem>
  )
}
