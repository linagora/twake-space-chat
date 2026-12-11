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

/** The composer of a room as `useRoomComposer` gives it. */
export interface RoomComposer {
  botCommands: ReturnType<typeof useCommandSuggestions>
  /** « Pierre is typing… », null when nobody is. */
  typingLabel: string | null
  messageActions: ReturnType<typeof useMessageActions>
  uploads: ReturnType<typeof useConversationUploads>
  voice: ReturnType<typeof useVoiceMessage>
  poll: Poll
  meeting: ScheduleMeeting
  /** « Associate a meeting » of « / »: the menu it opens under the field. */
  associate: ReturnType<typeof useAssociateMeeting>
  /** The dialogs of the poll, the meeting and « Associate a meeting ». */
  dialogs: ReactElement
  /**
   * Gives the caret to the message field when it is drawn again, as an
   * expanded thread does when it leaves (D762): the `compose` state of D509,
   * the address unchanged. Used by Back from a thread beside a call (#962).
   */
  composeOnReturn: () => void
}

interface Poll {
  /** The button of the « + », absent where the client cannot send one. */
  action: { label: string; onClick: () => void } | undefined
  dialog: ReactElement | null
}

/**
 * What the composer of a room works with: the commands of its bots, who is
 * typing, the actions on its messages (reply, edit, react…) and the sending
 * of a new one, the files going up, the voice message, the poll and the
 * meeting of Twake Calendar.
 *
 * How it works: composes the hooks of each (`useMessageActions`,
 * `useConversationUploads`, `useVoiceMessage`), wires sending to them, and
 * keeps two Effects that synchronise with the outside: « is typing » stops
 * when the room is left, and an unsent text is kept as a draft when the page
 * goes away (`pagehide`).
 *
 * Used by: ChatPane, which hands the result to ChatPaneFooter.
 */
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
  /** Where a failure is told, in words; null clears it. */
  report: (problem: string | null) => void
  /** Down to the last message: the user sends one. */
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

  // Typed or made for the user (the meeting): sent, shown at once, its
  // failure told
  const send = async (
    text: string,
    options: SendMessageOptions
  ): Promise<SendMessageUseCaseResult> => {
    const sending = app.messages.sendMessage(roomId, text, options)
    // The bubble at once: the client holds it before this read reaches it,
    // without waiting for the refresh of the whole account (LiveUpdates)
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
    // No reply, nor thread, where the user may not post
    room.mayPost,
    draftKey(roomId),
    // « Create a task » of the composer tells the room: plain text, never a command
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
  // Never a command of a bot: the text starts with its 📅, not the title
  const meeting = useScheduleMeeting(roomId, (text, created) => {
    report(null)
    stickToBottom()
    void send(text, { input: 'pointer', meeting: created })
  })
  // The same menu as the meetings of the room info, for the « / » of the composer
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

/** An unsent text is kept as a draft when the page goes away. */
function useKeepDraftOnLeave(
  roomId: string,
  messages: ConversationRoom['messages']
): void {
  // The messages of the last render, read when the page goes away: the
  // listener stays the same while they change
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

/** « Pierre is typing… », null when nobody is. */
function useTypingLabel(roomId: string, isDirect: boolean): string | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: typingNames = [] } = useQuery({
    queryKey: chatKeys.typing(accountKey, roomId),
    queryFn: () => app.messages.fetchTypingNames(roomId)
  })
  // Leaving the room stops « is typing » there
  useEffect(
    () => () => {
      app.messages.notifyTyping(roomId, false)
    },
    [app, roomId]
  )
  return describeTyping(typingNames, t, isDirect)
}

/** The button of a new poll, where the client can send one, and its dialog. */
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
