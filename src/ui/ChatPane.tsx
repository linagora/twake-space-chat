import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Icon, Info } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  CircularProgress,
  IconButton,
  Typography
} from '@linagora/twake-mui'

import { matchMembers } from '@/domain/mention'
import { Composer, type ComposerSuggestion } from '@/ds/Composer/Composer'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'
import { Timeline } from '@/ds/Timeline/Timeline'
import { TypingIndicator } from '@/ds/TypingIndicator/TypingIndicator'

import { MessageItem, startsGroup } from './MessageItem'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { chatKeys, chatViewQuery, roomListQuery } from './queries'
import { useI18n, type Translate } from './useI18n'
import { useMessageActions } from './useMessageActions'

/** The size of an image file, null for any other file or one the browser cannot read. */
/** « Pierre is typing… », two names, then « Several people… ». */
function describeTyping(names: readonly string[], t: Translate): string | null {
  const [first, second] = names
  if (first === undefined) return null
  if (second === undefined) return t('chat.typingOne', { name: first })
  if (names.length === 2) return t('chat.typingTwo', { first, second })
  return t('chat.typingMany')
}

async function readImageDimensions(
  file: File
): Promise<{ width: number; height: number } | null> {
  if (!file.type.startsWith('image/')) return null
  try {
    const bitmap = await createImageBitmap(file)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return dimensions
  } catch {
    return null
  }
}

export function ChatPane({
  roomId,
  isInfoOpen,
  onToggleInfo,
  onOpenThread
}: {
  roomId: string
  isInfoOpen: boolean
  onToggleInfo: () => void
  onOpenThread: (threadId: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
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

  // The open room is synced in full, even outside the room list window
  useEffect(() => {
    void app.openRoom(roomId, 'pointer')
  }, [app, roomId])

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

  const { data: members = [] } = useQuery({
    queryKey: ['members', accountKey, roomId],
    queryFn: () => app.fetchRoomMembers(roomId)
  })
  const suggestMembers = (query: string): ComposerSuggestion[] =>
    matchMembers(members, query, userId).map(member => ({
      id: member.userId,
      label: member.name,
      detail: member.userId,
      avatar: (
        <PersonAvatar name={member.name} mxcUrl={member.avatarUrl} size={28} />
      )
    }))
  const { data: typingNames = [] } = useQuery({
    queryKey: ['typing', accountKey, roomId],
    queryFn: () => app.fetchTypingNames(roomId)
  })
  // Leaving the room stops « is typing » there
  useEffect(
    () => () => {
      app.notifyTyping(roomId, false)
    },
    [app, roomId]
  )

  const messageActions = useMessageActions(
    roomId,
    setProblem,
    async (text, replyToId, mentions) => {
      setProblem(null)
      wasNearBottom.current = true
      app.notifyTyping(roomId, false)
      const result = await app.sendMessage(
        roomId,
        text,
        'keyboard',
        replyToId,
        mentions
      )
      if (!result.ok) setProblem(describe(result.error))
    },
    true
  )
  const attach = async (file: File): Promise<void> => {
    setProblem(null)
    wasNearBottom.current = true
    const result = await app.sendAttachment(
      roomId,
      {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: new Uint8Array(await file.arrayBuffer()),
        dimensions: await readImageDimensions(file)
      },
      'pointer'
    )
    if (!result.ok) setProblem(describe(result.error))
  }

  return (
    <Stack grow>
      <PaneHeader
        level={1}
        avatar={
          view ? (
            <PersonAvatar
              name={view.info.name}
              mxcUrl={view.info.avatarUrl}
              size={36}
            />
          ) : null
        }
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
        {isPending || !view ? (
          <Stack align="center" padding={3}>
            <CircularProgress aria-label={t('common.loading')} />
          </Stack>
        ) : null}
        {view && messages.length === 0 ? (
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
            isFirstOfGroup={startsGroup(messages, index)}
            onOpenThread={onOpenThread}
            actions={messageActions.actionsFor(message)}
          />
        ))}
      </Timeline>
      <TypingIndicator label={describeTyping(typingNames, t)} />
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
        key={messageActions.composer.key}
        placeholder={t('chat.composer')}
        attachLabel={t('chat.attach')}
        sendLabel={t('common.send')}
        context={messageActions.composer.context}
        initialText={messageActions.composer.initialText}
        onSend={messageActions.composer.onSend}
        suggest={suggestMembers}
        suggestionsLabel={t('chat.mentionSuggestions')}
        onTextChange={text => {
          app.notifyTyping(roomId, text.trim() !== '')
        }}
        onAttach={file => {
          void attach(file)
        }}
      />
      {messageActions.dialog}
    </Stack>
  )
}
