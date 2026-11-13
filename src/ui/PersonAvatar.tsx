import { type ReactElement } from 'react'

import { avatarThumbnailSize } from '@/domain/mediaUrl'
import { AssistantAvatar } from '@/ds/AssistantAvatar/AssistantAvatar'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PresenceBadge } from '@/ds/PresenceBadge/PresenceBadge'

import { useMediaUrl } from './useMediaUrl'
import { usePresence } from './useStatus'

/** The avatar with the dot of the presence of that person (needs the app). */
function WithPresence({
  userId,
  size,
  children
}: {
  userId: string
  size: number
  children: ReactElement
}): ReactElement {
  const presence = usePresence(userId)
  const state = !presence
    ? null
    : presence.isOnline
      ? 'online'
      : presence.isAway
        ? 'away'
        : 'offline'
  return (
    <PresenceBadge state={state} size={size}>
      {children}
    </PresenceBadge>
  )
}

/** The picture of a person or a room, or its initials. */
export function PersonAvatar({
  name,
  mxcUrl,
  size,
  inButton = false,
  isAssistant = false,
  presenceOf,
  isGone = false
}: {
  name: string
  mxcUrl: string | null
  size: number
  /** Inside a button named otherwise: the initials are drawn by CSS. */
  inButton?: boolean
  /**
   * The assistant of the user, or the conversation with it: its icon, white
   * on the blue of the AI button, wherever it shows (the list, the conversation, profiles).
   */
  isAssistant?: boolean
  /** The person whose presence dot shows on the avatar. */
  presenceOf?: string | null
  /** The other person of a direct room left or was deactivated (D186): a ghost. */
  isGone?: boolean
}): ReactElement {
  const src = useMediaUrl(
    isAssistant ? null : mxcUrl,
    avatarThumbnailSize(size)
  )
  const avatar = isAssistant ? (
    <AssistantAvatar size={size} />
  ) : (
    <NameAvatar
      name={name}
      size={size}
      src={src ?? undefined}
      inButton={inButton}
      ghost={isGone}
    />
  )
  return presenceOf && !isAssistant && !isGone ? (
    <WithPresence userId={presenceOf} size={size}>
      {avatar}
    </WithPresence>
  ) : (
    avatar
  )
}
