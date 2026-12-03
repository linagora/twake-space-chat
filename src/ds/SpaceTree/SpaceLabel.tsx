// Local design system: the logo (or initials) of a space and its name, on one
// line. « No space » takes no logo but the room of one, so names line up.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { clampLines } from '@/ds/text'

/**
 * Logo or initials (28 px, hidden from assistive tech so the accessible name
 * stays the name alone) followed by `name`. Used by: SpaceTree, the « In the
 * space » picker of CreateRoomScreen.
 */
export function SpaceLabel({
  name,
  avatarUrl,
  avatar,
  hasNoAvatar = false
}: {
  name: string
  avatarUrl?: string | null
  /**
   * The 28 px avatar, drawn by the caller: a logo is an mxc:// URL that only
   * the app can turn into one an <img> loads (`PersonAvatar`). Wins over
   * `avatarUrl`, which must then be a loadable URL.
   */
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
      {/* Its own box: it shrinks and cuts, a long word never widens the row */}
      <Box component="span" sx={{ minWidth: 0, ...clampLines(1) }}>
        {name}
      </Box>
    </>
  )
}
