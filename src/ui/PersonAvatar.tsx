import { type ReactElement } from 'react'

import { type PresenceState } from '@/application/ports/Presence'
import { avatarThumbnailSize } from '@/domain/mediaUrl'
import { AssistantAvatar } from '@/ds/AssistantAvatar/AssistantAvatar'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PresenceBadge } from '@/ds/PresenceBadge/PresenceBadge'

import { useMediaUrl } from './useMediaUrl'
import { usePresence } from './useStatus'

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
  inButton?: boolean
  isAssistant?: boolean
  presenceOf?: string | null
  presence?: PresenceState | null
  isGone?: boolean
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
