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
  onTranslate?: (prompt: ScribePrompt) => void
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
