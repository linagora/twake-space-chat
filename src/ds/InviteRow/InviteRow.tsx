import { type ReactElement } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'

export interface InviteRowProps {
  name: string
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
      <NameAvatar size={roomAvatarSize(0, false)} name={name} />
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
