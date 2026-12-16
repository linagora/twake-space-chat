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

/**
 * The replies of a thread and its composer: in the window of a thread (D3),
 * or beside the call it is the chat of (D105).
 *
 * How it works: reads the thread with TanStack Query and hands its messages
 * to `useMessageActions`, whose « Reply » quotes a message as in the room,
 * where the user may post; the reply and the files sent meanwhile go into the
 * thread with that quote.
 *
 * Used by: ThreadPanel (the window), CallThreadBand (beside the call).
 */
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
  /** A reply quote goes to its message in the room of the thread. */
  onOpenQuote?: (messageId: string) => void
  /** Each new value puts the caret in the reply field (the window, D509). */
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

  // A reply of the user brings the thread down; one of others, only a
  // reader who is at the bottom
  const atBottom = useRef(true)
  const lastId = messages?.at(-1)?.id
  const isLastOwn = messages?.at(-1)?.isOwn ?? false
  useEffect(() => {
    const element = scroller.current
    if (element && (atBottom.current || isLastOwn)) {
      moveToBottom(element, atBottom)
    }
  }, [lastId])

  // What the window shows reads the thread, its root left to the main timeline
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

  // A link to a reply of this thread (`?thread=` and `?event=`, a pinned
  // reply): scrolled to and highlighted
  const [searchParams] = useSearchParams()
  const focusEventId =
    searchParams.get('thread') === threadId ? searchParams.get('event') : null
  const isLoaded = messages !== undefined
  // Each link counts, even to the reply already linked
  const linkKey = useLinkKey()
  useEffect(() => {
    if (!focusEventId || !isLoaded) return
    const target = document.getElementById(`message-${focusEventId}`)
    if (!target) return
    atBottom.current = false
    target.scrollIntoView({ block: 'center' })
  }, [focusEventId, isLoaded, linkKey])

  // A reply quotes the message it answers, as in the room (reverses D88)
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
        {/* A banner at the top, as in the room */}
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
        {/* A supervised bot account writes nothing before « Take over » (D945) */}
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

/**
 * The user may post in the room, so reply in its threads: their power level
 * reaches the one needed to post (`canPost`). Not known yet (the room or the
 * level not read): allowed, as `mayPostIn` does for the room.
 */
function useMayPost(roomId: string, room: Room | undefined): boolean {
  const { app, accountKey } = useChatApp()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  return !room || !permissions || canPost(room, permissions.ownPowerLevel)
}
