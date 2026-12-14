import {
  useCallback,
  type Dispatch,
  type ReactElement,
  type SetStateAction
} from 'react'

import { type Message } from '@/domain/message'
import { type ScribePrompt } from '@/domain/scribe'

import { MessageToolbarFor } from './MessageItem'
import { type MessageActions } from './useMessageActions'

/**
 * What a toolbar of an album calls when its menu opens or closes, for the
 * album to tint its row. Each toolbar (the album's own, one per tile) also
 * reports `false` as it mounts and unmounts: only the one that holds the
 * menu may clear it, never another. Stable (`useCallback`): the toolbar runs
 * an Effect on it, and its cleanup would otherwise close the menu.
 *
 * Used by: ImageAlbum.
 */
export function useMenuReport(
  setOwner: Dispatch<SetStateAction<string | null>>,
  owner: string
): (isOpen: boolean) => void {
  return useCallback(
    (isOpen: boolean) => {
      setOwner(current => (isOpen ? owner : current === owner ? null : current))
    },
    [setOwner, owner]
  )
}

/** The hover toolbar of the bubble, on its last image; none if unsent or deleted. */
export function albumToolbar({
  roomId,
  last,
  actions,
  isOnRight: onRight,
  onOpenProfile,
  onOpenThread,
  onTranslate,
  onMenuOpenChange
}: {
  roomId: string
  last: Message
  actions?: MessageActions
  isOnRight: boolean
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
  onOpenThread?: (threadId: string) => void
  /** Translates the caption of the album. */
  onTranslate?: (prompt: ScribePrompt) => void
  /** Tells the album when the menu of this toolbar opens or closes. */
  onMenuOpenChange?: (isOpen: boolean) => void
}): ReactElement | undefined {
  if (!actions || last.sendStatus !== 'sent' || last.notice === 'deleted')
    return undefined
  return (
    <MessageToolbarFor
      roomId={roomId}
      messageId={last.id}
      actions={actions}
      hoverAlign={onRight ? 'bubble' : 'safe-bubble'}
      onOpenProfile={onOpenProfile}
      onTranslate={onTranslate}
      onMenuOpenChange={onMenuOpenChange}
      onStartThread={
        onOpenThread && actions.onReply
          ? () => {
              onOpenThread(last.id)
            }
          : undefined
      }
    />
  )
}
