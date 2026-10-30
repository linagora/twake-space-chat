// Local design system: who has read, under the newest message each one read
// (D470), as small avatars or as a line of names. With a `list`, a press lists
// everyone who read the message, with the time (D501); without, nothing to
// press, the « Seen » submenu of the message lists them (D486).
// Candidate for twake-ui.
import { type ReactElement, type ReactNode, useState } from 'react'

import {
  Box,
  ButtonBase,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography
} from '@linagora/twake-mui'

import { AvatarStack } from '@/ds/AvatarStack/AvatarStack'
import { type MessageToolbarSubmenuRow } from '@/ds/MessageToolbar/MessageToolbar'

/** Avatars past this many are a count. */
const MAX_AVATARS = 5

export interface SeenByList {
  /** Names the list for screen readers. */
  label: string
  /** Everyone who read the message. */
  rows: readonly MessageToolbarSubmenuRow[]
  /** Lets the caller fetch the rows while the list is open. */
  onOpenChange: (isOpen: boolean) => void
}

export interface SeenByProps {
  variant: 'avatars' | 'names'
  /** « Seen by Alice, Bob and 2 others »: the line, or the name of the avatars. */
  label: string
  /** One per reader, in their order. */
  avatars: readonly ReactNode[]
  /** Under a message on the right: the row ends at its right edge. */
  isEnd?: boolean
  list?: SeenByList
}

export function SeenBy({
  variant,
  label,
  avatars,
  isEnd = false,
  list
}: SeenByProps): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const toggle = (next: HTMLElement | null): void => {
    setAnchor(next)
    list?.onOpenChange(next !== null)
  }
  const rest = avatars.length - MAX_AVATARS
  const content =
    variant === 'names' ? (
      <Typography
        variant="caption"
        color="text.secondary"
        noWrap
        aria-hidden={list ? true : undefined}
      >
        {label}
      </Typography>
    ) : (
      <>
        <AvatarStack>{avatars.slice(0, MAX_AVATARS)}</AvatarStack>
        {rest > 0 ? (
          <Typography
            component="span"
            variant="caption"
            color="text.secondary"
            aria-hidden
            sx={{ ml: 0.5 }}
          >
            +{rest}
          </Typography>
        ) : null}
      </>
    )
  return (
    <Box
      data-testid="seen-by"
      data-variant={variant}
      sx={{
        display: 'flex',
        justifyContent: isEnd ? 'flex-end' : 'flex-start',
        mt: 0.25
      }}
    >
      {list ? (
        <>
          <Tooltip title={variant === 'avatars' ? label : ''}>
            <ButtonBase
              aria-label={label}
              aria-haspopup="menu"
              aria-expanded={anchor !== null}
              onClick={event => {
                toggle(event.currentTarget)
              }}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 24,
                minWidth: 24,
                px: 0.25,
                borderRadius: 1,
                maxWidth: '100%'
              }}
            >
              {content}
            </ButtonBase>
          </Tooltip>
          <Menu
            anchorEl={anchor}
            open={anchor !== null}
            onClose={() => {
              toggle(null)
            }}
            // Through the portal, a right click would still reach the bubble
            // and open the menu of the message
            onContextMenu={event => {
              event.stopPropagation()
            }}
            anchorOrigin={{
              vertical: 'top',
              horizontal: isEnd ? 'right' : 'left'
            }}
            transformOrigin={{
              vertical: 'bottom',
              horizontal: isEnd ? 'right' : 'left'
            }}
            slotProps={{
              list: { 'aria-label': list.label },
              paper: { sx: { maxHeight: 320, overflowY: 'auto' } }
            }}
          >
            {list.rows.map(row => (
              <MenuItem
                key={row.key}
                data-testid="seen-by-row"
                onClick={() => {
                  toggle(null)
                  row.onClick()
                }}
              >
                <ListItemIcon>{row.avatar}</ListItemIcon>
                <ListItemText
                  primary={row.label}
                  secondary={row.secondary}
                  slotProps={{ primary: { variant: 'body2' } }}
                />
              </MenuItem>
            ))}
          </Menu>
        </>
      ) : variant === 'names' ? (
        content
      ) : (
        <Tooltip title={label}>
          <Box
            role="img"
            aria-label={label}
            sx={{ display: 'inline-flex', alignItems: 'center', px: 0.25 }}
          >
            {content}
          </Box>
        </Tooltip>
      )}
    </Box>
  )
}
