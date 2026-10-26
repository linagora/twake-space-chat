import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Bell,
  CheckCircle,
  Cross,
  Dash,
  Dots,
  Icon,
  Sound,
  Up
} from '@linagora/twake-icons'

import { type ThreadPref } from '@/domain/threadFollow'
import { FloatingWindow } from '@/ds/FloatingWindow/FloatingWindow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { toPlainText } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import {
  MessageToolbarMenu,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { VolumeOff } from '@/ds/icons'

import { ThreadConversation } from './ThreadConversation'
import { useChatApp } from './chatAppContext'
import { focusMessage } from './focusMessage'
import { chatKeys, LOCAL_READ } from './queries'
import { useI18n } from './useI18n'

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
  // As the menu of a message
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
            icon: <Icon icon={Bell} size={16} />,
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
            icon: <Icon icon={follow.isMuted ? Sound : VolumeOff} size={16} />,
            onClick: () => {
              choose(follow.isMuted ? 'follow' : 'mute')
            },
            'data-testid': 'thread-mute'
          }
        ]
      : [])
  ]
  // The same query as the conversation: its first message names the thread
  const { data: messages } = useQuery({
    queryKey: ['thread', accountKey, roomId, threadId],
    queryFn: () => app.threads.fetchThreadMessages(roomId, threadId),
    networkMode: LOCAL_READ
  })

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
          subtitle={messages?.[0] ? toPlainText(messages[0].text) : undefined}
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
              <IconAction
                label={t('common.close')}
                onClick={() => {
                  onClose()
                  // Back on the root of the thread in the conversation
                  setTimeout(() => {
                    focusMessage(threadId)
                  })
                }}
              >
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
      <ThreadConversation
        roomId={roomId}
        threadId={threadId}
        problem={problem}
        onProblem={setProblem}
        onOpenProfile={onOpenProfile}
      />
    </FloatingWindow>
  )
}
