import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Check, Download, Icon, Info } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  IconButton,
  Typography
} from '@linagora/twake-mui'

import { type Message } from '@/domain/message'
import { Composer } from '@/ds/Composer/Composer'
import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { Notice } from '@/ds/Notice/Notice'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'
import { ThreadCard } from '@/ds/ThreadCard/ThreadCard'
import { Timeline } from '@/ds/Timeline/Timeline'

import { useChatApp } from './chatAppContext'
import { formatAge, formatTime } from './format'
import { chatKeys, chatViewQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

/** A new author, or this long a pause, starts a group of messages. */
const GROUP_GAP_MS = 5 * 60_000

function MessageItem({
  roomId,
  message,
  isFirstOfGroup
}: {
  roomId: string
  message: Message
  isFirstOfGroup: boolean
}): ReactElement {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const { attachment, thread } = message

  const download = async (): Promise<void> => {
    if (!attachment) return
    const result = await app.openAttachment(roomId, message.id, 'pointer')
    if (!result.ok) return
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(result.data)], { type: attachment.mimeType })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = attachment.name
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <MessageBubble
      data-testid="message"
      isOwn={message.isOwn}
      isFirstOfGroup={isFirstOfGroup}
      author={message.senderName}
      text={message.undecryptable ? '' : message.text}
      time={formatTime(message.sentAt, lang)}
      status={
        message.isOwn && message.isReadByOthers ? (
          <Icon icon={Check} size={12} />
        ) : null
      }
    >
      {message.undecryptable ? (
        <Notice
          title={t('chat.undecryptable')}
          help={t('chat.undecryptableHelp')}
        />
      ) : null}
      {attachment ? (
        <Chip
          icon={<Icon icon={Download} size={14} />}
          label={attachment.name}
          title={t('chat.download', { name: attachment.name })}
          onClick={() => {
            void download()
          }}
        />
      ) : null}
      {thread ? (
        <ThreadCard
          data-testid="thread-card"
          title={thread.title || t('chat.thread')}
          countLabel={t('chat.messageCount', {
            smart_count: thread.replyCount
          })}
          lastAuthor={thread.lastReply?.senderName ?? null}
          lastText={thread.lastReply?.text ?? null}
          lastWhen={
            thread.lastReply
              ? formatAge(thread.lastReply.sentAt, Date.now(), lang)
              : null
          }
          isUnread={thread.unread.unreadCount > 0}
          onClick={() => undefined}
        />
      ) : null}
    </MessageBubble>
  )
}

export function ChatPane({
  roomId,
  isInfoOpen,
  onToggleInfo
}: {
  roomId: string
  isInfoOpen: boolean
  onToggleInfo: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: view, isPending } = useQuery(
    chatViewQuery(app, accountKey, roomId)
  )
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const unread =
    rooms?.find(entry => entry.room.id === roomId)?.unread.unreadCount ?? 0
  const [problem, setProblem] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const wasNearBottom = useRef(true)
  const lastMarked = useRef<string>('')

  const messages = view?.messages ?? []
  const lastId = messages.at(-1)?.id ?? ''

  // Read what is on screen: once per new message
  useEffect(() => {
    const key = `${lastId}:${String(unread)}`
    if (unread > 0 && lastMarked.current !== key) {
      lastMarked.current = key
      void app.markRoomAsRead(roomId, 'pointer')
    }
  }, [app, roomId, lastId, unread])

  // Stay at the bottom while new messages arrive, unless the user scrolled up
  useEffect(() => {
    const element = scroller.current
    if (element && wasNearBottom.current)
      element.scrollTop = element.scrollHeight
  }, [messages.length, lastId])

  const loadOlder = useMutation({
    mutationFn: async () => {
      const element = scroller.current
      const before = element?.scrollHeight ?? 0
      wasNearBottom.current = false
      await app.loadOlderMessages(roomId, 'pointer')
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
      // Keep the reader where they were
      requestAnimationFrame(() => {
        if (element) element.scrollTop = element.scrollHeight - before
      })
    }
  })

  const describe = (error: string): string =>
    error === 'room_not_ready'
      ? t('chat.notReady')
      : t('chat.sendFailed', { reason: error })

  const send = async (text: string): Promise<void> => {
    setProblem(null)
    wasNearBottom.current = true
    const result = await app.sendMessage(roomId, text, 'keyboard')
    if (!result.ok) setProblem(describe(result.error))
  }
  const attach = async (file: File): Promise<void> => {
    setProblem(null)
    wasNearBottom.current = true
    const result = await app.sendAttachment(
      roomId,
      {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: new Uint8Array(await file.arrayBuffer())
      },
      'pointer'
    )
    if (!result.ok) setProblem(describe(result.error))
  }

  const startsGroup = (index: number): boolean => {
    const previous = messages[index - 1]
    const current = messages[index]
    if (!current || previous?.senderId !== current.senderId) return true
    return current.sentAt - previous.sentAt > GROUP_GAP_MS
  }

  return (
    <Stack grow>
      <PaneHeader
        level={1}
        withAvatar
        title={view?.info.name ?? ''}
        subtitle={
          view ? t('info.members', { count: view.info.memberCount }) : undefined
        }
        actions={
          <IconButton
            aria-label={isInfoOpen ? t('info.hide') : t('info.show')}
            title={isInfoOpen ? t('info.hide') : t('info.show')}
            aria-pressed={isInfoOpen}
            onClick={onToggleInfo}
          >
            <Icon icon={Info} />
          </IconButton>
        }
      />
      <Timeline
        scroller={scroller}
        onScroll={isNearBottom => {
          wasNearBottom.current = isNearBottom
        }}
      >
        {view?.hasOlderMessages ? (
          <Stack align="center" paddingY={1}>
            <Button
              size="small"
              disabled={loadOlder.isPending}
              onClick={() => {
                loadOlder.mutate()
              }}
            >
              {t('chat.older')}
            </Button>
          </Stack>
        ) : null}
        {!isPending && messages.length === 0 ? (
          <Stack padding={3} textAlign="center">
            <Typography variant="body2" color="text.secondary">
              {t('chat.noMessages')}
            </Typography>
          </Stack>
        ) : null}
        {messages.map((message, index) => (
          <MessageItem
            key={message.id}
            roomId={roomId}
            message={message}
            isFirstOfGroup={startsGroup(index)}
          />
        ))}
      </Timeline>
      {problem ? (
        <Alert
          severity="warning"
          role="alert"
          onClose={() => {
            setProblem(null)
          }}
        >
          {problem}
        </Alert>
      ) : null}
      <Composer
        placeholder={t('chat.composer')}
        attachLabel={t('chat.attach')}
        sendLabel={t('common.send')}
        onSend={text => {
          void send(text)
        }}
        onAttach={file => {
          void attach(file)
        }}
      />
    </Stack>
  )
}
