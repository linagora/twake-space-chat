import { type ReactElement } from 'react'

import { Avatar, getInitials, nameToColor } from '@linagora/twake-mui'

import { AvatarInitials } from '@/ds/AvatarInitials/AvatarInitials'

import { useMediaUrl } from './useMediaUrl'

/** The picture of a person or a room, or its initials. */
export function PersonAvatar({
  name,
  mxcUrl,
  size,
  inButton = false
}: {
  name: string
  mxcUrl: string | null
  size: number
  /** Inside a button named otherwise: the initials are drawn by CSS. */
  inButton?: boolean
}): ReactElement {
  const initials = getInitials(name, '')
  const src = useMediaUrl(mxcUrl, size * 2)
  return (
    <Avatar size={size} color={nameToColor(name)} src={src ?? undefined} alt="">
      {inButton ? <AvatarInitials initials={initials} /> : initials}
    </Avatar>
  )
}
