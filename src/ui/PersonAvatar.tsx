import { type ReactElement } from 'react'

import { AssistantAvatar } from '@/ds/AssistantAvatar/AssistantAvatar'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'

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
   * on the blue of the AI button, wherever it shows (the list, the conversation, profiles).
   */
  isAssistant?: boolean
}): ReactElement {
  const src = useMediaUrl(isAssistant ? null : mxcUrl, size * 2)
  if (isAssistant) {
    return <AssistantAvatar size={size} />
  }
  return (
    <NameAvatar
      name={name}
      size={size}
      src={src ?? undefined}
      inButton={inButton}
    />
  )
}
