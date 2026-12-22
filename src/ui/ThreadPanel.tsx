import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

import { Cross, Dash, Dots, Icon, Up } from '@linagora/twake-icons'
import { useMediaQuery, useTheme } from '@linagora/twake-mui'

import { FloatingWindow } from '@/ds/FloatingWindow/FloatingWindow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { toPlainText } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { KeyScope } from '@/ds/KeyScope/KeyScope'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { UnreadBadge } from '@/ds/RoomRow/RoomRow'
import { CloseFullscreen, OpenInFull } from '@/ds/icons'

import { PinnedBar } from './PinnedBar'
import { ThreadConversation } from './ThreadConversation'
import { ThreadRoomLink } from './ThreadRoomLink'
import { useChatApp } from './chatAppContext'
import { chatKeys, LOCAL_READ } from './queries'
import { useI18n } from './useI18n'
import { useThreadEscape } from './useThreadEscape'
import { useThreadMenu } from './useThreadMenu'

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
  onOpenRoom,
  onOpenQuote,
  onOpenProfile
}: {
  roomId: string
  threadId: string
  isFolded?: boolean
  unreadCount?: number
  isExpanded?: boolean
  onToggleExpanded: () => void
  onToggleFolded: () => void
  onLeaveExpanded?: () => void
  onClose: () => void
  onOpenRoom: () => void
  onOpenQuote?: (messageId: string) => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
  const { t } = useI18n()
  const isMinimized = isFolded
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const { app, accountKey } = useChatApp()
  const [problem, setProblem] = useState<string | null>(null)
  const navigate = useNavigate()
  const isPhone = useMediaQuery(useTheme().breakpoints.down('md'))
  const { isResolved, menuItems } = useThreadMenu({
    roomId,
    threadId,
    closeMenu: () => {
      setMenu(null)
    },
    onProblem: setProblem,
    onOpenRoom: () => {
      openRoom('menu')
    },
    onSummarise: () => {
      if (isPhone) onClose()
      else (isExpanded ? onLeaveExpanded : onToggleFolded)?.()
      void navigate(
        `/rooms/${encodeURIComponent(roomId)}?assistant=${encodeURIComponent(threadId)}`
      )
    }
  })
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
  const openRoom = (source: 'subtitle' | 'menu'): void => {
    app.tracking.trackUiAction({
      name: 'thread_room_opened',
      roomId,
      source,
      input: 'pointer'
    })
    onOpenRoom()
  }
  const leave = isExpanded ? onLeaveExpanded : onToggleFolded
  const onEscape = useThreadEscape({ roomId, isFolded, isExpanded, leave })
  const rootText = toPlainText(messages?.[0]?.text ?? '') || undefined

  const header = (
    <PaneHeader
      focusKey={isMinimized ? undefined : threadId}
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
      subtitle={
        rootText ? (
          <ThreadRoomLink
            roomId={roomId}
            isMinimized={isMinimized}
            onOpenRoom={() => {
              openRoom('subtitle')
            }}
          />
        ) : undefined
      }
      onTitleClick={isMinimized ? toggleFolded : undefined}
      isBarClickable={isMinimized}
      titleActionLabel={isMinimized ? t('chat.restoreThread') : undefined}
      actions={
        <>
          {!isMinimized ? (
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
            onClick={onClose}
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
        onOpenQuote={onOpenQuote}
        focusKey={isMinimized ? undefined : threadId}
      />
    </>
  )
  if (isExpanded)
    return (
      <KeyScope onKeyDown={onEscape} data-thread-id={threadId}>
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
      data-thread-id={threadId}
      header={header}
      onKeyDown={onEscape}
    >
      {body}
    </FloatingWindow>
  )
}
