import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { CheckCircle, Cross, Dash, Dots, Icon, Up } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

import { type ThreadPref } from '@/domain/threadFollow'
import { DropZone } from '@/ds/DropZone/DropZone'
import { FloatingWindow } from '@/ds/FloatingWindow/FloatingWindow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Loading } from '@/ds/Loading/Loading'
import {
  MessageToolbarMenu,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { Stack } from '@/ds/Stack/Stack'
import { Timeline } from '@/ds/Timeline/Timeline'

import { ConversationComposer } from './ConversationComposer'
import { MessageRun } from './MessageRun'
import { MessageSelectionBar } from './MessageSelectionBar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { draftKey } from './drafts'
import { chatKeys } from './queries'
import { useCommandSuggestions } from './useCommandSuggestions'
import { useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useMessageActions } from './useMessageActions'

/**
 * A thread in a window over the room (DECISION.md D3): it folds down to its
 * header, or closes.
 */
export function ThreadPanel({
  roomId,
  threadId,
  onClose,
  onOpenProfile
}: {
  roomId: string
  threadId: string
  onClose: () => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
  const { t } = useI18n()
  const [isMinimized, setIsMinimized] = useState(false)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const { app, accountKey } = useChatApp()
  const scroller = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const resolutionKey = ['thread-resolution', accountKey, roomId, threadId]
  const { data: resolution } = useQuery({
    queryKey: resolutionKey,
    queryFn: () => app.threads.fetchThreadResolution(roomId, threadId)
  })
  const isResolved = resolution?.isResolved ?? false
  const followKey = ['thread-follow', accountKey, roomId, threadId]
  const { data: follow } = useQuery({
    queryKey: followKey,
    queryFn: () => app.threads.fetchThreadFollow(roomId, threadId)
  })
  const choose = (pref: ThreadPref): void => {
    setMenu(null)
    void (async () => {
      const result = await app.threads.saveThreadPref(
        roomId,
        threadId,
        pref,
        'pointer'
      )
      if (!result.ok) {
        setProblem(t('chat.threadFollowFailed'))
        return
      }
      // The sync brings the state back; show it at once
      queryClient.setQueryData(followKey, {
        isFollowing: pref !== 'unfollow',
        isMuted: pref === 'mute'
      })
      // The threads of the room and the activity view read the same choice
      void queryClient.invalidateQueries({
        queryKey: chatKeys.threads(accountKey, roomId)
      })
      void queryClient.invalidateQueries({ queryKey: ['activity', accountKey] })
    })()
  }
  const toggleResolved = (): void => {
    void (async () => {
      const result = await app.threads.saveThreadResolved(
        roomId,
        threadId,
        !isResolved,
        'pointer'
      )
      if (!result.ok) {
        setProblem(t('chat.threadResolveFailed'))
        return
      }
      // The sync brings the state back; show it at once
      queryClient.setQueryData(resolutionKey, {
        ...resolution,
        isResolved: !isResolved
      })
    })()
  }
  // As the menu of a message: an icon on the main action only
  const menuItems: MessageToolbarMenuItem[] = [
    ...(resolution?.canChange
      ? [
          {
            label: isResolved
              ? t('chat.reopenThread')
              : t('chat.markThreadResolved'),
            icon: <Icon icon={CheckCircle} size={16} />,
            onClick: toggleResolved,
            'data-testid': 'thread-resolve'
          }
        ]
      : []),
    ...(follow
      ? [
          {
            label: follow.isFollowing
              ? t('chat.unfollowThread')
              : t('chat.followThread'),
            onClick: () => {
              choose(follow.isFollowing ? 'unfollow' : 'follow')
            },
            'data-testid': 'thread-follow'
          }
        ]
      : []),
    ...(follow?.isFollowing
      ? [
          {
            label: follow.isMuted
              ? t('chat.unmuteThread')
              : t('chat.muteThread'),
            onClick: () => {
              choose(follow.isMuted ? 'follow' : 'mute')
            },
            'data-testid': 'thread-mute'
          }
        ]
      : [])
  ]
  const { data: messages } = useQuery({
    queryKey: ['thread', accountKey, roomId, threadId],
    queryFn: () => app.threads.fetchThreadMessages(roomId, threadId)
  })

  // A reply of the user brings the thread down; one of others, only a
  // reader who is at the bottom
  const atBottom = useRef(true)
  const lastId = messages?.at(-1)?.id
  const isLastOwn = messages?.at(-1)?.isOwn ?? false
  useEffect(() => {
    const element = scroller.current
    if (element && (atBottom.current || isLastOwn)) {
      atBottom.current = true
      element.scrollTop = element.scrollHeight
    }
  }, [lastId])

  // Replies of a thread follow each other: no quote inside it
  const botCommands = useCommandSuggestions(roomId)
  const messageActions = useMessageActions(
    roomId,
    setProblem,
    async (text, _replyToId, mentions) => {
      setProblem(null)
      const result = await app.threads.replyInThread(roomId, threadId, text, {
        input: 'keyboard',
        mentions,
        commands: botCommands.commands
      })
      if (!result.ok) {
        setProblem(
          t('chat.sendFailed', { reason: describeError(t, result.error) })
        )
      }
    },
    false,
    draftKey(roomId, threadId)
  )

  const uploads = useConversationUploads({
    roomId,
    threadId,
    report: setProblem,
    isReady: messages !== undefined,
    draft: {
      key: draftKey(roomId, threadId),
      clear: messageActions.composer.clearDraft
    }
  })
  const { attachments } = uploads

  return (
    <FloatingWindow
      label={t('chat.thread')}
      isMinimized={isMinimized}
      data-testid="thread-panel"
      header={
        <PaneHeader
          focusKey={threadId}
          title={t('chat.thread')}
          titleMark={
            isResolved ? (
              <ResolvedMark label={t('chat.threadResolved')} />
            ) : undefined
          }
          subtitle={messages?.[0]?.text}
          actions={
            <>
              {/* Resolve, follow and mute: rarer, in the menu */}
              {menuItems.length > 0 && !isMinimized ? (
                <IconAction
                  label={t('chat.moreActions')}
                  aria-haspopup="menu"
                  aria-expanded={menu !== null}
                  data-testid="thread-menu"
                  onClick={event => {
                    setMenu(event.currentTarget)
                  }}
                >
                  <Icon icon={Dots} />
                </IconAction>
              ) : null}
              <IconAction
                label={
                  isMinimized
                    ? t('chat.restoreThread')
                    : t('chat.minimizeThread')
                }
                data-testid="thread-minimize"
                onClick={() => {
                  app.tracking.trackUiAction({
                    name: 'thread_window_minimized',
                    roomId,
                    isMinimized: !isMinimized,
                    input: 'pointer'
                  })
                  setIsMinimized(!isMinimized)
                }}
              >
                <Icon icon={isMinimized ? Up : Dash} />
              </IconAction>
              <IconAction label={t('common.close')} onClick={onClose}>
                <Icon icon={Cross} />
              </IconAction>
            </>
          }
        />
      }
    >
      <MessageToolbarMenu
        anchor={menu}
        items={menuItems}
        onClose={() => {
          setMenu(null)
        }}
      />
      <DropZone label={t('chat.dropToSend')} onDrop={uploads.attach}>
        <Stack grow>
          <Timeline
            label={t('chat.threadTimeline')}
            scroller={scroller}
            atBottom={atBottom}
          >
            {messages === undefined ? (
              <Loading label={t('common.loading')} />
            ) : null}
            {messages ? (
              <MessageRun
                roomId={roomId}
                messages={messages}
                actionsFor={messageActions.actionsFor}
                onOpenProfile={onOpenProfile}
                selection={messageActions.selection}
              />
            ) : null}
            {attachments.outgoing}
          </Timeline>
          {uploads.progress}
          {problem ? (
            <Stack paddingX={2}>
              <Typography variant="body2" color="error" role="alert">
                {problem}
              </Typography>
            </Stack>
          ) : null}
          {messageActions.selection.ids ? (
            <MessageSelectionBar
              roomId={roomId}
              messages={messages ?? []}
              ids={messageActions.selection.ids}
              onDone={messageActions.selection.stop}
              notify={messageActions.selection.notify}
            />
          ) : (
            <ConversationComposer
              roomId={roomId}
              placeholder={t('chat.replyInThread')}
              messageActions={messageActions}
              uploads={uploads}
              botCommands={botCommands}
              messages={messages ?? []}
              report={setProblem}
            />
          )}
          {messageActions.dialog}
          {uploads.dialogs}
        </Stack>
      </DropZone>
    </FloatingWindow>
  )
}
