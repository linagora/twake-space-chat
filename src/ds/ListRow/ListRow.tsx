// Local design system: the rows of the other tabs of the left column
// (Contacts, Activity) drawn as those of the room list (D191): 8 px around
// and between, the content 24 px from the edges, 48 px high, the same pill
// of 12 px under the pointer and when selected, a line between two rows.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  List,
  ListItemButton,
  type ListItemButtonProps,
  type ListProps
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { ROW_LINE, ROW_PILL } from '@/ds/RoomRow/RoomRow'
import { CAN_HOVER } from '@/ds/hover'

/** The inset of the content of a row from each edge of the list, in px. */
const CONTENT_INSET = ROW_LINE.right

/**
 * A list of `ListItem`s, a line between two of them (none in Compact, as the
 * room list). Rows with the avatar of a room row (`hasAvatars`) draw it as the
 * room list does, from the start of the name; other rows across their content.
 */
export function ListRows({
  hasAvatars = false,
  isSpaced = false,
  ...props
}: ListProps & {
  hasAvatars?: boolean
  /** 4 px of air on each side of the line, so a grey pill never touches it. */
  isSpaced?: boolean
}): ReactElement {
  const isDense = useDense()
  return (
    <List
      dense
      {...props}
      sx={{
        // A row without a button (text and its own control) as far in as
        // the content of `ListRowButton`, and as its line
        '& > .MuiListItem-padding': { px: `${String(CONTENT_INSET)}px` },
        ...(!isDense && isSpaced && { '& > li': { py: '4px' } }),
        ...(!isDense && {
          '& > li + li::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            ...(hasAvatars
              ? ROW_LINE
              : { left: CONTENT_INSET, right: CONTENT_INSET }),
            borderTop: 1,
            borderColor: 'divider'
          }
        })
      }}
    />
  )
}

/** The button of a row, as a row of the room list: 8 px in, 16 px padding. */
export function ListRowButton(props: ListItemButtonProps): ReactElement {
  const isDense = useDense()
  return (
    <ListItemButton
      {...props}
      sx={{
        mx: 1,
        px: 2,
        py: isDense ? 0.25 : 0.5,
        gap: 1,
        minHeight: isDense ? 36 : 48,
        ...ROW_PILL,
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
