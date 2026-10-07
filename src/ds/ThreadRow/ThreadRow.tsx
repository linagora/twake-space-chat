// Local design system: a thread under its room in a list, as Discord shows
// it: a line bent from the avatar of the room to the title of the thread.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, ListItemButton, Typography, useTheme } from '@linagora/twake-mui'

import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { UnreadBadge, treeGuides } from '@/ds/RoomRow/RoomRow'

/** The indent of one level of spaces in a room row, in px. */
const LEVEL_INDENT_PX = 24
/** The centre of the avatar of a room at the top, in px from the list. */
const AVATAR_CENTRE_PX = 32

export function ThreadRow({
  title,
  lastAt = [],
  isSelected,
  isLast = true,
  unread,
  resolvedLabel,
  onOpen,
  'data-testid': testId
}: {
  /** The beginning of its root message (a Matrix thread has no name). */
  title: string
  /** Where its room sits in its spaces (`lastAt` of `RoomRow`). */
  lastAt?: readonly boolean[]
  isSelected: boolean
  /** The last thread of its room: the line stops at it. */
  isLast?: boolean
  /** What the user has not read in it; nothing shows without. */
  unread?: { count: number; hasMention: boolean; label: string }
  /** Said and drawn as a check when the thread is resolved. */
  resolvedLabel?: string
  onOpen: () => void
  'data-testid'?: string
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const left = AVATAR_CENTRE_PX + lastAt.length * LEVEL_INDENT_PX
  const isUnread =
    unread !== undefined && (unread.count > 0 || unread.hasMention)

  return (
    <Box
      component="li"
      sx={{
        listStyle: 'none',
        position: 'relative',
        // The lines of the spaces above that go on past the room
        ...treeGuides(lastAt, palette.divider, false),
        // The bent line, from the room above (or the thread before) down to
        // half the row, then across to the title
        '&::before': {
          content: '""',
          position: 'absolute',
          left: left - 1,
          top: 0,
          height: '50%',
          width: 12,
          borderLeft: 2,
          borderBottom: 2,
          borderColor: 'divider',
          borderBottomLeftRadius: 8
        },
        // Down to the next thread
        ...(!isLast && {
          '&::after': {
            content: '""',
            position: 'absolute',
            left: left - 1,
            top: '50%',
            bottom: 0,
            borderLeft: 2,
            borderColor: 'divider'
          }
        })
      }}
    >
      <ListItemButton
        selected={isSelected}
        onClick={onOpen}
        data-testid={testId}
        aria-current={isSelected ? 'page' : undefined}
        sx={{
          gap: 1,
          ml: `${String(left + 16)}px`,
          mr: 1,
          px: 1,
          py: 0.25,
          minHeight: 32,
          borderRadius: '8px',
          '&.Mui-selected, &.Mui-selected:hover': {
            backgroundColor: theme.alpha(palette.primary.main, 0.12)
          }
        }}
      >
        {resolvedLabel ? <ResolvedMark label={resolvedLabel} /> : null}
        <Typography
          variant="body2"
          component="div"
          noWrap
          sx={{
            flex: 1,
            minWidth: 0,
            fontWeight: isUnread ? 700 : 400,
            color: isUnread || isSelected ? 'text.primary' : 'text.secondary'
          }}
        >
          {title}
        </Typography>
        {isUnread ? (
          <UnreadBadge
            count={unread.count}
            hasMention={unread.hasMention}
            label={unread.label}
          />
        ) : null}
      </ListItemButton>
    </Box>
  )
}
