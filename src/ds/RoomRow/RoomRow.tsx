// Local design system: a conversation in a list, with its unread count.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  Avatar,
  Box,
  getInitials,
  ListItemButton,
  ListItemText,
  nameToColor,
  useTheme
} from '@linagora/twake-mui'

export interface RoomRowProps {
  name: string
  unreadCount: number
  /** Someone named the user: the badge shows « @ » in red. */
  hasMention: boolean
  isSelected: boolean
  onOpen: () => void
  /** Accessible label of the badge (« 3 unread messages »). */
  unreadLabel: string
  'data-testid'?: string
}

export function RoomRow({
  name,
  unreadCount,
  hasMention,
  isSelected,
  onOpen,
  unreadLabel,
  'data-testid': testId
}: RoomRowProps): ReactElement {
  const theme = useTheme()
  const isUnread = unreadCount > 0 || hasMention

  return (
    <ListItemButton
      selected={isSelected}
      onClick={onOpen}
      data-testid={testId}
      aria-current={isSelected ? 'page' : undefined}
      sx={{ gap: 1.5, mx: 1, borderRadius: 2, py: 0.75 }}
    >
      <Avatar size="s" color={nameToColor(name)}>
        {getInitials(name, '')}
      </Avatar>
      <ListItemText
        primary={name}
        slotProps={{
          primary: {
            variant: 'body2',
            noWrap: true,
            sx: { fontWeight: isUnread ? 600 : 400 }
          }
        }}
      />
      {isUnread ? (
        <Box
          component="span"
          aria-label={unreadLabel}
          data-testid="unread-badge"
          sx={{
            minWidth: 20,
            height: 20,
            px: 0.75,
            borderRadius: 10,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 600,
            color: theme.palette.common.white,
            backgroundColor: hasMention
              ? theme.palette.error.main
              : theme.palette.primary.main
          }}
        >
          {hasMention ? '@' : unreadCount > 99 ? '99+' : unreadCount}
        </Box>
      ) : null}
    </ListItemButton>
  )
}
