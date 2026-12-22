import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { clampLines } from '@/ds/text'

export function SpaceLabel({
  name,
  avatarUrl,
  avatar,
  hasNoAvatar = false
}: {
  name: string
  avatarUrl?: string | null
  avatar?: ReactNode
  hasNoAvatar?: boolean
}): ReactElement {
  return (
    <>
      <Box
        aria-hidden
        sx={{ display: 'flex', width: 28, flexShrink: 0, mr: '12px' }}
      >
        {hasNoAvatar
          ? null
          : (avatar ?? (
              <NameAvatar name={name} size={28} src={avatarUrl ?? undefined} />
            ))}
      </Box>
      <Box component="span" sx={{ minWidth: 0, ...clampLines(1) }}>
        {name}
      </Box>
    </>
  )
}
