import { type ReactElement } from 'react'

import { Assistant, Icon } from '@linagora/twake-icons'
import { Avatar, nameToColor } from '@linagora/twake-mui'

import { AvatarInitials } from '@/ds/AvatarInitials/AvatarInitials'
import { getInitials } from '@/ds/AvatarInitials/initials'

import { useMediaUrl } from './useMediaUrl'

/** The picture of a person or a room, or its initials. */
export function PersonAvatar({
  name,
  mxcUrl,
  size,
  inButton = false,
  isAssistant = false
}: {
  name: string
  mxcUrl: string | null
  size: number
  /** Inside a button named otherwise: the initials are drawn by CSS. */
  inButton?: boolean
  /**
   * The assistant of the user, or the conversation with it: its icon, white
   * in the bubble, wherever it shows (the list, the conversation, profiles).
   */
  isAssistant?: boolean
}): ReactElement {
  const initials = getInitials(name)
  const src = useMediaUrl(isAssistant ? null : mxcUrl, size * 2)
  if (isAssistant) {
    return (
      <Avatar size={size} color={nameToColor(name)} alt="">
        <Icon icon={Assistant} size={Math.round(size * 0.6)} color="#fff" />
      </Avatar>
    )
  }
  return (
    <Avatar size={size} color={nameToColor(name)} src={src ?? undefined} alt="">
      {inButton ? <AvatarInitials initials={initials} /> : initials}
    </Avatar>
  )
}
