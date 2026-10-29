// Local design system: who has read, under the newest message each one read
// (D470), as small avatars or as a line of names; a press lists everyone who
// read the message, with the time (D472). Candidate for twake-ui.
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

export interface SeenByProps {
  variant: 'avatars' | 'names'
  /** « Seen by Alice, Bob and 2 others »: the line, or the name of the avatars. */
  label: string
  /** One per reader, in their order. */
  avatars: readonly ReactNode[]
  /** Under a message on the right: the row ends at its right edge. */
  isEnd?: boolean
  /** Names the list for screen readers. */
  listLabel: string
  /** Everyone who read the message, empty until `onOpen` has fetched them. */
  rows: readonly MessageToolbarSubmenuRow[]
  onOpen: () => void
}

export function SeenBy({
  variant,
  label,
  avatars,
  isEnd = false,
  listLabel,
  rows,
  onOpen
}: SeenByProps): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const rest = avatars.length - MAX_AVATARS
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
      <Tooltip title={variant === 'avatars' ? label : ''}>
        <ButtonBase
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          onClick={event => {
            setAnchor(event.currentTarget)
            onOpen()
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
          {variant === 'names' ? (
            <Typography
              variant="caption"
              color="text.secondary"
              noWrap
              aria-hidden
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
          )}
        </ButtonBase>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
        // Through the portal, a right click would still reach the bubble and
        // open the menu of the message
        onContextMenu={event => {
          event.stopPropagation()
        }}
        anchorOrigin={{ vertical: 'top', horizontal: isEnd ? 'right' : 'left' }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: isEnd ? 'right' : 'left'
        }}
        slotProps={{
          list: { 'aria-label': listLabel },
          paper: { sx: { maxHeight: 320 } }
        }}
      >
        {rows.map(row => (
          <MenuItem
            key={row.key}
            data-testid="seen-by-row"
            onClick={() => {
              setAnchor(null)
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
    </Box>
  )
}
