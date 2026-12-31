import { type ReactElement } from 'react'

import { Icon, Plus } from '@linagora/twake-icons'
import { Box, ListItemButton, useTheme } from '@linagora/twake-mui'

import { LEVEL_INDENT, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { ROW_PILL } from '@/ds/RoomRow/rowLooks'
import { rem } from '@/ds/rem'

export function AddRoomRow({
  label,
  name,
  depth,
  isDense,
  onClick
}: {
  label: string
  name: string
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
