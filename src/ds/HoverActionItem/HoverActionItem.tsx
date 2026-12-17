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
        '& > .MuiListItemButton-root': { pr: 2 },
        '& .MuiListItemSecondaryAction-root': {
          opacity: 0,
          right: 8,
          top: 2,
          transform: 'none'
        },
        '& .MuiListItemSecondaryAction-root:has(:focus-visible)': {
          opacity: 1
        },
        '&:has(.MuiListItemSecondaryAction-root > *):has(:focus-visible) [data-gives-way]':
          { visibility: 'hidden' },
        [CAN_HOVER]: {
          '&:hover .MuiListItemSecondaryAction-root': { opacity: 1 },
          '&:has(.MuiListItemSecondaryAction-root > *):hover [data-gives-way]':
            { visibility: 'hidden' }
        },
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
