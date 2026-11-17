// Local design system: the logo (or initials) of a space and its name, on one
// line. « No space » takes no logo but the room of one, so names line up.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'

/**
 * Logo or initials (28 px, hidden from assistive tech so the accessible name
 * stays the name alone) followed by `name`. Used by: SpaceTree, the « In the
 * space » picker of CreateRoomScreen.
 */
export function SpaceLabel({
  name,
  avatarUrl,
  hasNoAvatar = false
}: {
  name: string
  avatarUrl?: string | null
  hasNoAvatar?: boolean
}): ReactElement {
  return (
    <>
      <Box
        aria-hidden
        sx={{ display: 'flex', width: 28, flexShrink: 0, mr: '12px' }}
      >
        {hasNoAvatar ? null : (
          <NameAvatar name={name} size={28} src={avatarUrl ?? undefined} />
        )}
      </Box>
      {name}
    </>
  )
}
