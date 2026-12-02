import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { type ScribePrompt } from '@/domain/scribe'

import { MessageToolbarFor } from './MessageItem'
import { type MessageActions } from './useMessageActions'

/** The hover toolbar of the bubble, on its last image; none if unsent or deleted. */
export function albumToolbar({
  roomId,
  last,
  actions,
  isOnRight: onRight,
  onOpenProfile,
  onOpenThread,
  onTranslate
}: {
  roomId: string
  last: Message
  actions?: MessageActions
  isOnRight: boolean
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
  onOpenThread?: (threadId: string) => void
  /** Translates the caption of the album. */
  onTranslate?: (prompt: ScribePrompt) => void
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
