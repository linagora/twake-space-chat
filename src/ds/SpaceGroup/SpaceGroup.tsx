// Local design system: a space of the room list and its open rooms in one
// raised card, and the « Add a room » line that ends it, as the design of
// twake-on-matrix#3855. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Icon, Plus } from '@linagora/twake-icons'
import { Box, List, ListItemButton, useTheme } from '@linagora/twake-mui'

import { LEVEL_INDENT, ROW_PILL, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { rem } from '@/ds/rem'

/**
 * A space and what it holds, in one rounded card a little raised from the
 * list. An item of the list that holds a list: the rows inside stay list
 * items (RGAA 9.3). A plain render of props; the colours are CSS variables
 * of the theme, so they follow the light or dark scheme.
 *
 * Used by: RoomList (each space at the top of the list).
 */
export function SpaceGroup({
  children
}: {
  /** The row of the space, then the item that holds its rooms. */
  children: ReactNode
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      component="li"
      data-testid="space-card"
      sx={{
        listStyle: 'none',
        mx: 1,
        my: 0.5,
        py: 0.5,
        ...ROW_PILL,
        backgroundColor: palette.action.hover
      }}
    >
      <List dense disablePadding>
        {children}
      </List>
    </Box>
  )
}

/**
 * « Add a room », the last line of an open space: a dashed circle with a
 * « + » and the label, both in primary, indented as the rooms of the space.
 * A list item holding one button, named by `name` (« Add a room to
 * Projet ») so that each line of the list has its own accessible name,
 * while it reads `label`.
 *
 * Used by: RoomList (the end of an open space the user may add a room to).
 */
export function AddRoomRow({
  label,
  name,
  depth,
  isDense,
  onClick
}: {
  label: string
  /** The accessible name: the label with the name of its space. */
  name: string
  /** The depth of the rooms of the space: the line lines up with them. */
  depth: number
  isDense: boolean
  onClick: () => void
}): ReactElement {
  const palette = useTheme().vars.palette
  const size = roomAvatarSize(depth, isDense)
  return (
    <Box component="li" sx={{ listStyle: 'none', px: '8px' }}>
      <ListItemButton
        data-testid="space-add-room"
        aria-label={name}
        onClick={onClick}
        sx={{
          gap: 1,
          pl: 2 + depth * LEVEL_INDENT,
          py: 0.5,
          minHeight: 36,
          ...ROW_PILL,
          color: palette.primary.main,
          fontSize: rem(14),
          fontWeight: 500,
          letterSpacing: '0.25px'
        }}
      >
        <Box
          aria-hidden
          sx={{
            width: size,
            height: size,
            flexShrink: 0,
            borderRadius: '50%',
            border: `1px dashed ${palette.primary.main}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon icon={Plus} size={14} />
        </Box>
        {label}
      </ListItemButton>
    </Box>
  )
}
