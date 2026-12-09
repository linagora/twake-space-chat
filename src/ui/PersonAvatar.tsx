import { type ReactElement } from 'react'

import { type PresenceState } from '@/application/ports/Presence'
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
  return (
    <PresenceDot presence={usePresence(userId)} size={size}>
      {children}
    </PresenceDot>
  )
}

/** The dot of a presence already read, on the avatar. */
function PresenceDot({
  presence,
  size,
  children
}: {
  presence: PresenceState | null
  size: number
  children: ReactElement
}): ReactElement {
  const state = !presence
    ? null
    : presence.isDoNotDisturb
      ? 'dnd'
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
  presence,
  isGone = false,
  radius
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
  /**
   * The presence of that person, already read by the caller (ContactRow,
   * #1356): its dot shows without a second subscription. Wins over
   * `presenceOf`.
   */
  presence?: PresenceState | null
  /** The other person of a direct room left or was deactivated (D186): a ghost. */
  isGone?: boolean
  /** A rounded square of this radius in px, instead of a disc. */
  radius?: number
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
      radius={radius}
    />
  )
  return isAssistant || isGone
    ? avatar
    : withPresence(avatar, size, presence, presenceOf)
}

/** The avatar with the dot of a presence given, or read for `presenceOf`. */
function withPresence(
  avatar: ReactElement,
  size: number,
  presence: PresenceState | null | undefined,
  presenceOf: string | null | undefined
): ReactElement {
  if (presence !== undefined) {
    return (
      <PresenceDot presence={presence} size={size}>
        {avatar}
      </PresenceDot>
    )
  }
  return presenceOf ? (
    <WithPresence userId={presenceOf} size={size}>
      {avatar}
    </WithPresence>
  ) : (
    avatar
  )
}
