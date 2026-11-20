import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement, type ReactNode } from 'react'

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
import { KeyScope } from '@/ds/KeyScope/KeyScope'
import {
  MessageToolbarMenu,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { UnreadBadge } from '@/ds/RoomRow/RoomRow'
import { CloseFullscreen, OpenInFull, VolumeOff } from '@/ds/icons'

import { PinnedBar } from './PinnedBar'
import { ThreadConversation } from './ThreadConversation'
import { useChatApp } from './chatAppContext'
import { focusMessage } from './focusMessage'
import { chatKeys, LOCAL_READ } from './queries'
import { useI18n } from './useI18n'
import { useThreadEscape } from './useThreadEscape'

/**
 * A thread in a window over the room (DECISION.md D3): it folds down to its
 * header, or closes. Expanded, it leaves the window for the middle column,
 * in place of the conversation (D406).
 *
 * A reply the user has not read opens it folded (`isFolded`) with the
 * count in its title (`unreadCount`, D575): the window is then the tell, on
 * every screen. The folded state is the caller's (`onToggleFolded`), so that
 * it survives the window being drawn again, in the middle column and back.
 *
 * Escape pressed anywhere inside leaves it without closing it (Dxxx,
 * `useThreadEscape`, one `onKeyDown` at its root).
 *
 * Used by: RoomsScreen (the windows, and the middle column of a room).
 */
export function ThreadPanel({
  roomId,
  threadId,
  isFolded = false,
  unreadCount = 0,
  isExpanded = false,
  onToggleExpanded,
  onToggleFolded,
  onLeaveExpanded,
  onClose,
  onOpenProfile
}: {
  roomId: string
  threadId: string
  isFolded?: boolean
  unreadCount?: number
  isExpanded?: boolean
  onToggleExpanded: () => void
  onToggleFolded: () => void
  /** Escape in the expanded thread: back to its window, folded. */
  onLeaveExpanded?: () => void
  onClose: () => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
  const { t } = useI18n()
  const isMinimized = isFolded
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const { app, accountKey } = useChatApp()
  const [problem, setProblem] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const resolutionKey = chatKeys.threadResolution(accountKey, roomId, threadId)
  const { data: resolution } = useQuery({
    queryKey: resolutionKey,
    queryFn: () => app.threads.fetchThreadResolution(roomId, threadId)
  })
  const isResolved = resolution?.isResolved ?? false
  const followKey = chatKeys.threadFollow(accountKey, roomId, threadId)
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
      void queryClient.invalidateQueries({
        queryKey: chatKeys.activity(accountKey)
      })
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
    queryKey: chatKeys.thread(accountKey, roomId, threadId),
    queryFn: () => app.threads.fetchThreadMessages(roomId, threadId),
    networkMode: LOCAL_READ
  })

  const toggleFolded = (): void => {
    app.tracking.trackUiAction({
      name: 'thread_window_minimized',
      roomId,
      isMinimized: !isMinimized,
      input: 'pointer'
    })
    onToggleFolded()
  }
  const leave = isExpanded ? onLeaveExpanded : onToggleFolded
  const onEscape = useThreadEscape({ roomId, isFolded, isExpanded, leave })
  // An empty text (a picture alone) leaves the title to « Thread »
  const rootText = toPlainText(messages?.[0]?.text ?? '') || undefined

  const header = (
    <PaneHeader
      // A folded window takes no focus: it folds under the keyboard (Dxxx)
      focusKey={isMinimized ? undefined : threadId}
      // Titled like a chat, by what it is about; « Thread » small under it
      title={rootText ?? t('chat.thread')}
      titleMark={
        <>
          {isResolved ? (
            <ResolvedMark label={t('chat.threadResolved')} />
          ) : null}
          {unreadCount > 0 ? (
            <UnreadBadge
              count={unreadCount}
              hasMention={false}
              label={t('rooms.unread', { smart_count: unreadCount })}
              data-testid="thread-unread"
            />
          ) : null}
        </>
      }
      subtitle={rootText ? t('chat.thread') : undefined}
      // A folded window opens from a press anywhere on its title
      onTitleClick={isMinimized ? toggleFolded : undefined}
      isBarClickable={isMinimized}
      titleActionLabel={isMinimized ? t('chat.restoreThread') : undefined}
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
          {isMinimized ? null : (
            <IconAction
              label={
                isExpanded ? t('chat.shrinkThread') : t('chat.expandThread')
              }
              data-testid="thread-expand"
              onClick={() => {
                app.tracking.trackUiAction({
                  name: 'thread_window_expanded',
                  roomId,
                  isExpanded: !isExpanded,
                  input: 'pointer'
                })
                onToggleExpanded()
              }}
            >
              <Icon icon={isExpanded ? CloseFullscreen : OpenInFull} />
            </IconAction>
          )}
          {isExpanded ? null : (
            <IconAction
              label={
                isMinimized ? t('chat.restoreThread') : t('chat.minimizeThread')
              }
              data-testid="thread-minimize"
              onClick={toggleFolded}
            >
              <Icon icon={isMinimized ? Up : Dash} />
            </IconAction>
          )}
          <IconAction
            label={t('common.close')}
            data-testid="thread-close"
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
  )
  const body: ReactNode = (
    <>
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
        // Opened with a mouse, the window takes the typing (D509)
        focusKey={isMinimized ? undefined : threadId}
      />
    </>
  )
  // In the middle column, in place of the conversation: the column frames it
  if (isExpanded)
    return (
      <KeyScope onKeyDown={onEscape}>
        {header}
        <PinnedBar roomId={roomId} threadId={threadId} />
        {body}
      </KeyScope>
    )
  return (
    <FloatingWindow
      label={t('chat.thread')}
      isMinimized={isMinimized}
      data-testid="thread-panel"
      header={header}
      onKeyDown={onEscape}
    >
      {body}
    </FloatingWindow>
  )
}
