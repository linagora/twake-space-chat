// Local design system: a conversation in a list, with its unread count, as
// in the Twake Space sidebar. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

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
  /** A picture of the room; initials when absent. */
  avatar?: ReactNode
  unreadCount: number
  /** Someone named the user: the badge shows « @ » in red. */
  hasMention: boolean
  isSelected: boolean
  onOpen: () => void
  /** Accessible label of the badge (« 3 unread messages »). */
  unreadLabel: string
  /** A menu button beside the row (not inside it: no button in a button). */
  menu?: ReactNode
  'data-testid'?: string
}

export function RoomRow({
  name,
  avatar,
  unreadCount,
  hasMention,
  isSelected,
  onOpen,
  unreadLabel,
  menu,
  'data-testid': testId
}: RoomRowProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  const isUnread = unreadCount > 0 || hasMention

  const row = (
    <ListItemButton
      selected={isSelected}
      onClick={onOpen}
      data-testid={testId}
      aria-current={isSelected ? 'page' : undefined}
      sx={{
        gap: 1.25,
        mx: 1,
        px: 1,
        py: 0.5,
        minHeight: 40,
        borderRadius: 2,
        color: isSelected ? palette.primary.dark : undefined,
        '&.Mui-selected': { backgroundColor: palette.action.selected }
      }}
    >
      {avatar ?? (
        <Avatar size={24} color={nameToColor(name)}>
          {getInitials(name, '')}
        </Avatar>
      )}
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
            minWidth: 18,
            height: 18,
            px: 0.5,
            borderRadius: 9,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 600,
            // The text colour of each background, in both schemes: white on
            // the light blue of the dark theme was 1.7:1
            color: hasMention ? 'error.contrastText' : 'primary.contrastText',
            backgroundColor: hasMention ? 'error.main' : 'primary.main'
          }}
        >
          {hasMention ? '@' : unreadCount > 99 ? '99+' : unreadCount}
        </Box>
      ) : null}
    </ListItemButton>
  )
  // A row of a list is an item of it (RGAA 9.3), with or without its menu
  return (
    <Box
      component="li"
      sx={{
        listStyle: 'none',
        position: 'relative',
        '& [data-row-menu]': { opacity: 0 },
        '&:hover [data-row-menu], & [data-row-menu]:focus-within, & [data-row-menu][data-open="true"]':
          { opacity: 1 }
      }}
    >
      {row}
      {menu ? (
        <Box
          data-row-menu
          sx={{
            position: 'absolute',
            right: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            backgroundColor: 'background.paper',
            borderRadius: 2
          }}
        >
          {menu}
        </Box>
      ) : null}
    </Box>
  )
}
