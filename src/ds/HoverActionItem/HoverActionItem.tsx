// Local design system: a list item whose action (an icon at its right)
// shows on its hover or keyboard focus only, as the menu of a room row: one
// per row would line the whole list with icons. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { ListItem } from '@linagora/twake-mui'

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
        // row marks `data-gives-way` (its time), only while it shows
        '& > .MuiListItemButton-root': { pr: 1 },
        // Opacity, not visibility: the action stays in the tab order
        '& .MuiListItemSecondaryAction-root': {
          opacity: 0,
          right: 8,
          // On the first line of the row, beside its title
          top: 2,
          transform: 'none'
        },
        '&:hover .MuiListItemSecondaryAction-root, & .MuiListItemSecondaryAction-root:has(:focus-visible)':
          { opacity: 1 },
        '&:has(.MuiListItemSecondaryAction-root > *):is(:hover, :has(:focus-visible)) [data-gives-way]':
          { visibility: 'hidden' }
      }}
    >
      {children}
    </ListItem>
  )
}
