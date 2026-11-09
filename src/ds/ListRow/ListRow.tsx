// Local design system: the rows of the other tabs of the left column
// (Contacts, Activity) drawn as those of the room list (D191): 8 px around
// and between, 48 px high, a line between two rows. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  List,
  ListItemButton,
  type ListItemButtonProps,
  type ListProps
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { CAN_HOVER } from '@/ds/hover'

/** A list of `ListItem`s, a line across between two of them (none in Compact, as the room list). */
export function ListRows(props: ListProps): ReactElement {
  const isDense = useDense()
  return (
    <List
      dense
      {...props}
      sx={{
        ...(!isDense && {
          '& > li + li::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 16,
            right: 16,
            borderTop: 1,
            borderColor: 'divider'
          }
        })
      }}
    />
  )
}

/** The button of a row, as a row of the room list. */
export function ListRowButton(props: ListItemButtonProps): ReactElement {
  const isDense = useDense()
  return (
    <ListItemButton
      {...props}
      sx={{
        mx: 1,
        px: 1,
        py: isDense ? 0.25 : 0.5,
        gap: 1,
        minHeight: isDense ? 36 : 48,
        '& .MuiListItemText-root': { my: 0, minWidth: 0 },
        // Selected: the grey tokens of the room list (D230)
        '&.Mui-selected': { backgroundColor: 'action.selected' },
        [CAN_HOVER]: {
          '&.Mui-selected:hover': { backgroundColor: 'action.focus' }
        }
      }}
    />
  )
}
