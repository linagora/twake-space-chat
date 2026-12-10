import { Fragment, type ReactElement } from 'react'

import { type OpenQuestion } from '@/domain/assistantQuestion'
import {
  groupAlbums,
  isSelectable,
  lastOwnSentId,
  startsDay,
  startsGroup,
  type Message
} from '@/domain/message'
import { type RoomLine } from '@/domain/roomLine'
import { DayDivider, NewMessagesDivider } from '@/ds/Divider/Divider'
import { RoomLine as LineRow } from '@/ds/RoomLine/RoomLine'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'
import { useGifsOff } from './RoomGifsSection'
import { RoomLineItem } from './RoomLineItem'
import { RootErrorBoundary } from './RootErrorBoundary'
import { formatDay } from './format'
import { useI18n } from './useI18n'
import { type useMessageActions } from './useMessageActions'

/**
 * The messages of a conversation one after the other, a divider at each new
 * day: the room and a thread draw them the same way. Images sent together
 * make one album (`groupAlbums`), except while messages are being ticked; a
 * GIF of a room that has them off never joins one (D146).
 */
export function MessageRun({
  roomId,
  messages,
  actionsFor,
  onOpenProfile,
  onOpenThread,
  onOpenQuote,
  focusEventId,
  firstNewId = null,
  selection,
  openQuestion = null,
  lines = []
}: {
  roomId: string
  messages: readonly Message[]
  actionsFor: ReturnType<typeof useMessageActions>['actionsFor']
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
  /** Absent in a thread: no thread inside it. */
  onOpenThread?: (threadId: string) => void
  /** Replaces the jump of a reply quote (a thread window: its room). */
  onOpenQuote?: (messageId: string) => void
  /** The message a link points to: highlighted. */
  focusEventId?: string | null
  /** The first message that was unread when the room opened. */
  firstNewId?: string | null
  /** Selection mode: the ticked messages, and how to tick one. */
  selection?: ReturnType<typeof useMessageActions>['selection']
  /** The yes/no question that buttons answer, under its message. */
  openQuestion?: OpenQuestion | null
  /** Created, added, left, renamed: each above the first message after it. */
  lines?: readonly RoomLine[]
}): ReactElement {
  const { t, lang } = useI18n()
  // Read once here, not by each message
  const gifsOff = useGifsOff(roomId)
  // Read ticks only on the newest own sent message: computed once, passed as
  // a boolean so the memoised rows stay still
  const ticksId = lastOwnSentId(messages)
  const runs = selection?.ids
    ? messages.map(message => [message])
    : groupAlbums(messages, firstNewId, gifsOff)
  // What a message that fails to render shows in its own row: the rest of
  // the conversation stays usable (#1446)
  const unshown = <LineRow>{t('chat.messageUnshown')}</LineRow>
  let index = 0
  let lineIndex = 0
  const linesBefore = (at: number): ReactElement[] => {
    const due: ReactElement[] = []
    for (let line = lines[lineIndex]; line && line.at <= at;) {
      due.push(<RoomLineItem key={line.id} line={line} />)
      line = lines[++lineIndex]
    }
    return due
  }
  return (
    <>
      {runs.map(run => {
        const start = index
        index += run.length
        const above = linesBefore(run[0]?.sentAt ?? 0)
        return (
          <Fragment key={run[0]?.id}>
            {above}
            {renderRun(run, start)}
          </Fragment>
        )
      })}
      {linesBefore(Infinity)}
    </>
  )

  function renderRun(
    run: Message[],
    start: number
  ): ReactElement | ReactElement[] {
    return run.length > 1 ? (
      <Fragment key={run[0]?.id}>
        {startsDay(messages, start) && run[0] ? (
          <DayDivider label={formatDay(run[0].sentAt, Date.now(), lang)} />
        ) : null}
        {run[0]?.id === firstNewId ? (
          <NewMessagesDivider label={t('chat.newMessages')} />
        ) : null}
        <RootErrorBoundary fallback={unshown}>
          <ImageAlbum
            roomId={roomId}
            messages={run}
            isFirstOfGroup={
              run[0]?.id === firstNewId || startsGroup(messages, start)
            }
            isLastOfGroup={endsGroup(start + run.length - 1)}
            showsTicks={run.some(m => m.id === ticksId)}
            focusEventId={focusEventId}
            actionsFor={actionsFor}
            onOpenProfile={onOpenProfile}
            onOpenThread={onOpenThread}
          />
        </RootErrorBoundary>
      </Fragment>
    ) : (
      run.map(message => renderOne(message, start))
    )
  }

  /** The next message starts another group: the avatar goes on this one. */
  function endsGroup(index: number): boolean {
    return (
      messages[index + 1]?.id === firstNewId || startsGroup(messages, index + 1)
    )
  }

  function renderOne(message: Message, index: number): ReactElement {
    return (
      <Fragment key={message.id}>
        {startsDay(messages, index) ? (
          <DayDivider label={formatDay(message.sentAt, Date.now(), lang)} />
        ) : null}
        {message.id === firstNewId ? (
          <NewMessagesDivider label={t('chat.newMessages')} />
        ) : null}
        <RootErrorBoundary fallback={unshown}>
          <MessageItem
            roomId={roomId}
            message={message}
            gifsOff={gifsOff}
            isFirstOfGroup={
              message.id === firstNewId || startsGroup(messages, index)
            }
            isLastOfGroup={endsGroup(index)}
            showsTicks={message.id === ticksId}
            onOpenThread={onOpenThread}
            onOpenQuote={onOpenQuote}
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
              openQuestion?.messageId === message.id ? openQuestion : null
            }
          />
        </RootErrorBoundary>
      </Fragment>
    )
  }
}
