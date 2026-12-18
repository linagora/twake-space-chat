import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import {
  type SendMessageOptions,
  type SendMessageUseCaseResult
} from '@/application/useCases/sendMessage'

import { useAssociateMeeting } from './RoomMeetingAssociate'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { draftKey, keepUnsentAsDraft } from './drafts'
import { describeTyping } from './format'
import { PollDialog } from './lazyPanels'
import { chatKeys, roomMeetingsQuery } from './queries'
import { markSendSubmitted } from './sendTiming'
import { useCommandSuggestions } from './useCommandSuggestions'
import { type ConversationRoom } from './useConversationRoom'
import { useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useMessageActions } from './useMessageActions'
import { type ScheduleMeeting, useScheduleMeeting } from './useScheduleMeeting'
import { useVoiceMessage } from './useVoiceMessage'

export interface RoomComposer {
  botCommands: ReturnType<typeof useCommandSuggestions>
  typingLabel: string | null
  messageActions: ReturnType<typeof useMessageActions>
  uploads: ReturnType<typeof useConversationUploads>
  voice: ReturnType<typeof useVoiceMessage>
  poll: Poll
  meeting: ScheduleMeeting
  associate: ReturnType<typeof useAssociateMeeting>
  dialogs: ReactElement
  composeOnReturn: () => void
}

interface Poll {
  action: { label: string; onClick: () => void } | undefined
  dialog: ReactElement | null
}

export function useRoomComposer({
  roomId,
  room,
  report,
  stickToBottom
}: {
  roomId: string
  room: Pick<
    ConversationRoom,
    'view' | 'isPending' | 'mayPost' | 'messages' | 'isDirect'
  >
  report: (problem: string | null) => void
  stickToBottom: () => void
}): RoomComposer {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useKeepDraftOnLeave(roomId, room.messages)
  const describe = (error: string): string =>
    error === 'room_not_ready'
      ? t('chat.notReady')
      : t('chat.sendFailed', { reason: describeError(t, error) })

  const botCommands = useCommandSuggestions(roomId)
  const typingLabel = useTypingLabel(roomId, room.isDirect)

  const send = async (
    text: string,
    options: SendMessageOptions
  ): Promise<SendMessageUseCaseResult> => {
    const sending = app.messages.sendMessage(roomId, text, options)
    void queryClient.invalidateQueries({
      queryKey: chatKeys.chatView(accountKey, roomId)
    })
    const result = await sending
    if (!result.ok) report(describe(result.error))
    return result
  }

  const messageActions = useMessageActions(
    roomId,
    report,
    async (text, replyToId, mentions, isSilent) => {
      report(null)
      stickToBottom()
      app.messages.notifyTyping(roomId, false)
      markSendSubmitted()
      const result = await send(text, {
        input: 'keyboard',
        replyToId,
        mentions,
        commands: botCommands.commands,
        ...(isSilent ? { isSilent } : {})
      })
      return !result.ok && result.error === 'unknown_command'
        ? 'refused'
        : undefined
    },
    room.mayPost,
    draftKey(roomId),
    text => {
      report(null)
      stickToBottom()
      void send(text, { input: 'pointer' })
    }
  )
  const uploads = useConversationUploads({
    roomId,
    threadId: null,
    report,
    isReady: !room.isPending && room.view !== undefined,
    reply: messageActions.composer.reply,
    onSending: stickToBottom
  })
  const voice = useVoiceMessage(roomId, report)
  const poll = usePoll(roomId, report)
  const meeting = useScheduleMeeting(roomId, (text, created) => {
    report(null)
    stickToBottom()
    void send(text, { input: 'pointer', meeting: created })
  })
  const { data: meetings } = useQuery(
    roomMeetingsQuery(app, accountKey, roomId)
  )
  const associate = useAssociateMeeting(roomId, meetings?.canChange === true)
  const navigate = useNavigate()
  const location = useLocation()
  return {
    botCommands,
    typingLabel,
    messageActions,
    uploads,
    voice,
    poll,
    meeting,
    associate,
    dialogs: (
      <>
        {poll.dialog}
        {meeting.dialog}
        {associate.dialogs}
      </>
    ),
    composeOnReturn: () => {
      void navigate(
        { pathname: location.pathname, search: location.search },
        { replace: true, state: { compose: true } }
      )
    }
  }
}

function useKeepDraftOnLeave(
  roomId: string,
  messages: ConversationRoom['messages']
): void {
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  useEffect(() => {
    const keep = (): void => {
      keepUnsentAsDraft(roomId, messagesRef.current)
    }
    window.addEventListener('pagehide', keep)
    return () => {
      window.removeEventListener('pagehide', keep)
    }
  }, [roomId])
}

function useTypingLabel(roomId: string, isDirect: boolean): string | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: typingNames = [] } = useQuery({
    queryKey: chatKeys.typing(accountKey, roomId),
    queryFn: () => app.messages.fetchTypingNames(roomId)
  })
  useEffect(
    () => () => {
      app.messages.notifyTyping(roomId, false)
    },
    [app, roomId]
  )
  return describeTyping(typingNames, t, isDirect)
}

function usePoll(roomId: string, report: (problem: string) => void): Poll {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isOpen, setIsOpen] = useState(false)
  return {
    action: app.messages.createPoll
      ? {
          label: t('poll.create'),
          onClick: () => {
            setIsOpen(true)
          }
        }
      : undefined,
    dialog: isOpen ? (
      <PollDialog
        roomId={roomId}
        onClose={() => {
          setIsOpen(false)
        }}
        onFailed={report}
      />
    ) : null
  }
}
