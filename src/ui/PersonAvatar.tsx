import { type ReactElement } from 'react'

import { Avatar, getInitials, nameToColor } from '@linagora/twake-mui'

import { useMediaUrl } from './useMediaUrl'

/** The picture of a person or a room, or its initials. */
export function PersonAvatar({
  name,
  mxcUrl,
  size
}: {
  name: string
  mxcUrl: string | null
  size: number
}): ReactElement {
  const src = useMediaUrl(mxcUrl, size * 2)
  return (
    <Avatar size={size} color={nameToColor(name)} src={src ?? undefined} alt="">
      {getInitials(name, '')}
    </Avatar>
  )
}
