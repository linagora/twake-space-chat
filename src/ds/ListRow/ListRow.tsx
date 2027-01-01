import { type ReactElement } from 'react'

import {
  List,
  ListItemButton,
  type ListItemButtonProps,
  type ListProps
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { ROW_LINE, ROW_PILL } from '@/ds/RoomRow/rowLooks'
import { CAN_HOVER } from '@/ds/hover'

const CONTENT_INSET = ROW_LINE.right

export function ListRows({
  hasAvatars = false,
  isSpaced = false,
  ...props
}: ListProps & {
  hasAvatars?: boolean
  isSpaced?: boolean
}): ReactElement {
  const isDense = useDense()
  return (
    <List
      dense
      {...props}
      sx={{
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
        '&.Mui-selected': { backgroundColor: 'action.selected' },
        [CAN_HOVER]: {
          '&.Mui-selected:hover': { backgroundColor: 'action.focus' }
        }
      }}
    />
  )
}
