import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Alert } from '@linagora/twake-mui'

import { shownUnreadCount } from '@/domain/readState'
import { canPost, type Room } from '@/domain/room'
import { DropZone } from '@/ds/DropZone/DropZone'
import { MessagesSkeleton } from '@/ds/MessagesSkeleton/MessagesSkeleton'
import { Stack } from '@/ds/Stack/Stack'
import { moveToBottom, Timeline } from '@/ds/Timeline/Timeline'

import { ConversationComposer } from './ConversationComposer'
import { MessageRun } from './MessageRun'
import { useOffersScribe } from './RoomScribeSection'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { draftKey } from './drafts'
import { MessageSelectionBar } from './lazyPanels'
import {
  chatKeys,
  LOCAL_READ,
  permissionsQuery,
  roomListQuery
} from './queries'
import { useIsReadOnly } from './takeOver'
import { useCommandSuggestions } from './useCommandSuggestions'
import { useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useLinkKey } from './useLinkKey'
import { useMessageActions } from './useMessageActions'
import { useReadOnScreen } from './useReadOnScreen'

export function ThreadConversation({
  roomId,
  threadId,
  problem,
  onProblem,
  onOpenProfile,
  onOpenQuote,
  focusKey
}: {
  roomId: string
  threadId: string
  problem: string | null
  onProblem: (problem: string | null) => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
  onOpenQuote?: (messageId: string) => void
  focusKey?: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const hasScribe = useOffersScribe(roomId)
  const isReadOnly = useIsReadOnly(roomId)
  const scroller = useRef<HTMLDivElement>(null)
  const { data: messages } = useQuery({
    queryKey: chatKeys.thread(accountKey, roomId, threadId),
    queryFn: () => app.threads.fetchThreadMessages(roomId, threadId),
    networkMode: LOCAL_READ
  })

  const atBottom = useRef(true)
  const lastId = messages?.at(-1)?.id
  const isLastOwn = messages?.at(-1)?.isOwn ?? false
  useEffect(() => {
    const element = scroller.current
    if (element && (atBottom.current || isLastOwn)) {
      moveToBottom(element, atBottom)
    }
  }, [lastId])

  const replies = useMemo(
    () => messages?.filter(message => message.id !== threadId),
    [messages, threadId]
  )
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const listed = rooms?.find(entry => entry.room.id === roomId)
  useReadOnScreen({
    roomId,
    threadId,
    unread: shownUnreadCount(listed),
    messages: replies,
    scroller,
    read: app.rooms.readOnScreen
  })

  const [searchParams] = useSearchParams()
  const focusEventId =
    searchParams.get('thread') === threadId ? searchParams.get('event') : null
  const isLoaded = messages !== undefined
  const linkKey = useLinkKey()
  useEffect(() => {
    if (!focusEventId || !isLoaded) return
    const target = document.getElementById(`message-${focusEventId}`)
    if (!target) return
    atBottom.current = false
    target.scrollIntoView({ block: 'center' })
  }, [focusEventId, isLoaded, linkKey])

  const mayPost = useMayPost(roomId, listed?.room)
  const botCommands = useCommandSuggestions(roomId)
  const messageActions = useMessageActions(
    roomId,
    onProblem,
    async (text, replyToId, mentions) => {
      onProblem(null)
      const result = await app.threads.replyInThread(roomId, threadId, text, {
        input: 'keyboard',
        replyToId,
        mentions,
        commands: botCommands.commands
      })
      if (result.ok) return undefined
      onProblem(
        t('chat.sendFailed', { reason: describeError(t, result.error) })
      )
      return result.error === 'unknown_command' ? 'refused' : undefined
    },
    mayPost,
    draftKey(roomId, threadId)
  )

  const uploads = useConversationUploads({
    roomId,
    threadId,
    report: onProblem,
    isReady: messages !== undefined,
    reply: messageActions.composer.reply
  })
  const { attachments } = uploads

  return (
    <DropZone
      label={t('chat.dropToSend')}
      onDrop={uploads.attach}
      disabled={messageActions.composer.isEditing || isReadOnly}
    >
      <Stack grow>
        <MessageSelectionBar
          roomId={roomId}
          messages={messages ?? []}
          ids={messageActions.selection.ids}
          onDone={messageActions.selection.stop}
        />
        {problem ? (
          <Alert
            severity="warning"
            role="alert"
            onClose={() => {
              onProblem(null)
            }}
            data-testid="composer-problem"
          >
            {problem}
          </Alert>
        ) : null}
        <Timeline
          label={t('chat.threadTimeline')}
          scroller={scroller}
          atBottom={atBottom}
        >
          {messages === undefined ? (
            <MessagesSkeleton
              label={t('common.loading')}
              data-testid="thread-loading"
            />
          ) : null}
          {messages ? (
            <MessageRun
              roomId={roomId}
              messages={messages}
              actionsFor={messageActions.actionsFor}
              onOpenProfile={onOpenProfile}
              onOpenQuote={onOpenQuote}
              selection={messageActions.selection}
              focusEventId={focusEventId}
            />
          ) : null}
          {attachments.outgoing}
        </Timeline>
        {uploads.progress}
        {isReadOnly ? null : (
          <ConversationComposer
            roomId={roomId}
            placeholder={t('chat.replyInThread')}
            messageActions={messageActions}
            uploads={uploads}
            botCommands={botCommands}
            messages={messages ?? []}
            report={onProblem}
            hasScribe={hasScribe}
            focusKey={focusKey}
          />
        )}
        {messageActions.dialog}
        {uploads.dialogs}
      </Stack>
    </DropZone>
  )
}

function useMayPost(roomId: string, room: Room | undefined): boolean {
  const { app, accountKey } = useChatApp()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  return !room || !permissions || canPost(room, permissions.ownPowerLevel)
}
