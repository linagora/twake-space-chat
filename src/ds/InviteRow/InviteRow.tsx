// Local design system: an invitation in the room list, at the measures of a
// room row (32 px avatar, 56 px high, same margins and type): its name, who
// invites, and « Join » / « Decline » under them. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import {
  Avatar,
  Box,
  Button,
  nameToColor,
  Typography
} from '@linagora/twake-mui'

import { getInitials } from '@/ds/AvatarInitials/initials'

export interface InviteRowProps {
  name: string
  /** « From Bob »; null when the inviter is not known. */
  from: string | null
  acceptLabel: string
  declineLabel: string
  onAccept: () => void
  onDecline: () => void
  'data-testid'?: string
}

export function InviteRow({
  name,
  from,
  acceptLabel,
  declineLabel,
  onAccept,
  onDecline,
  'data-testid': testId
}: InviteRowProps): ReactElement {
  return (
    <Box
      component="li"
      data-testid={testId}
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 1,
        mx: 1,
        px: 1,
        py: 1,
        minHeight: 56,
        borderRadius: '12px'
      }}
    >
      <Avatar size={32} color={nameToColor(name)}>
        {getInitials(name)}
      </Avatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle2" component="div" noWrap>
          {name}
        </Typography>
        {from ? (
          <Typography
            variant="caption"
            component="div"
            color="text.secondary"
            noWrap
          >
            {from}
          </Typography>
        ) : null}
        <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
          <Button
            size="small"
            variant="contained"
            data-testid="invite-accept"
            onClick={onAccept}
            sx={{ minHeight: 32, py: 0.25, px: 1.5, borderRadius: '8px' }}
          >
            {acceptLabel}
          </Button>
          <Button
            size="small"
            variant="outlined"
            data-testid="invite-decline"
            onClick={onDecline}
            sx={{ minHeight: 32, py: 0.25, px: 1.5, borderRadius: '8px' }}
          >
            {declineLabel}
          </Button>
        </Box>
      </Box>
    </Box>
  )
}

/** The list of the invitation rows. */
export function InviteList({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="ul"
      data-testid={testId}
      sx={{ m: 0, p: 0, listStyle: 'none' }}
    >
      {children}
    </Box>
  )
}
