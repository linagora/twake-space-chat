import { Fragment, type ReactElement } from 'react'

import { type OpenQuestion } from '@/domain/assistantQuestion'
import {
  isSelectable,
  startsDay,
  startsGroup,
  type Message
} from '@/domain/message'
import { DayDivider, NewMessagesDivider } from '@/ds/Divider/Divider'

import { MessageItem } from './MessageItem'
import { formatDay } from './format'
import { useI18n } from './useI18n'
import { type useMessageActions } from './useMessageActions'

/**
 * The messages of a conversation one after the other, a divider at each new
 * day: the room and a thread draw them the same way.
 */
export function MessageRun({
  roomId,
  messages,
  actionsFor,
  onOpenProfile,
  onOpenThread,
  focusEventId,
  firstNewId = null,
  selection,
  openQuestion = null
}: {
  roomId: string
  messages: readonly Message[]
  actionsFor: ReturnType<typeof useMessageActions>['actionsFor']
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
  /** Absent in a thread: no thread inside it. */
  onOpenThread?: (threadId: string) => void
  /** The message a link points to: highlighted. */
  focusEventId?: string | null
  /** The first message that was unread when the room opened. */
  firstNewId?: string | null
  /** Selection mode: the ticked messages, and how to tick one. */
  selection?: ReturnType<typeof useMessageActions>['selection']
  /** The yes/no question that buttons answer, under its message. */
  openQuestion?: OpenQuestion | null
}): ReactElement {
  const { t, lang } = useI18n()
  return (
    <>
      {messages.map((message, index) => (
        <Fragment key={message.id}>
          {startsDay(messages, index) ? (
            <DayDivider label={formatDay(message.sentAt, Date.now(), lang)} />
          ) : null}
          {message.id === firstNewId ? (
            <NewMessagesDivider label={t('chat.newMessages')} />
          ) : null}
          <MessageItem
            roomId={roomId}
            message={message}
            isFirstOfGroup={
              message.id === firstNewId || startsGroup(messages, index)
            }
            onOpenThread={onOpenThread}
            onOpenProfile={onOpenProfile}
            isHighlighted={message.id === focusEventId}
            actions={actionsFor(message)}
            selection={
              selection?.ids && isSelectable(message)
                ? {
                    isChecked: selection.ids.has(message.id),
                    onToggle: isRange => {
                      selection.toggle(
                        message.id,
                        isRange,
                        messages.filter(isSelectable).map(m => m.id)
                      )
                    }
                  }
                : undefined
            }
            question={
              openQuestion?.messageId === message.id ? openQuestion : undefined
            }
          />
        </Fragment>
      ))}
    </>
  )
}
