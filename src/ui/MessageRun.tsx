import { Fragment, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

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
import { MessageAddressProvider } from './messageAddress'
import { useI18n } from './useI18n'
import { type useMessageActions } from './useMessageActions'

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
  onOpenThread?: (threadId: string) => void
  onOpenQuote?: (messageId: string) => void
  focusEventId?: string | null
  firstNewId?: string | null
  selection?: ReturnType<typeof useMessageActions>['selection']
  openQuestion?: OpenQuestion | null
  lines?: readonly RoomLine[]
}): ReactElement {
  const { t, lang } = useI18n()
  const [searchParams] = useSearchParams()
  const gifsOff = useGifsOff(roomId)
  const ticksId = lastOwnSentId(messages)
  const runs = selection?.ids
    ? messages.map(message => [message])
    : groupAlbums(messages, firstNewId, gifsOff)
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
    <MessageAddressProvider>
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
    </MessageAddressProvider>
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

  function endsGroup(index: number): boolean {
    return (
      messages[index + 1]?.id === firstNewId || startsGroup(messages, index + 1)
    )
  }

  function highlightOf(message: Message): string | undefined {
    return message.id === focusEventId
      ? (searchParams.get('q') ?? undefined)
      : undefined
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
            highlight={highlightOf(message)}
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
