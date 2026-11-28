import { type ReactElement, useState } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { findCallThread } from '@/domain/call'
import { splitsCallChat } from '@/domain/conversationView'
import { Stack } from '@/ds/Stack/Stack'

import { ThreadConversation } from './ThreadConversation'
import { useChatApp } from './chatAppContext'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'

interface CallThread {
  /** The thread of the ongoing call, null outside a call of a channel. */
  callThreadId: string | null
  /** The thread shows in place of the channel. */
  isShown: boolean
  /**
   * A thread opened from the channel shown beside the call (#962), in the
   * column of the call in place of the channel; null otherwise.
   */
  openedThreadId: string | null
  /** The call thread or the opened thread shows: the channel is put away. */
  isCovered: boolean
  /**
   * Where a thread of the channel opens: in the column while the channel
   * shows beside the call (#962), else `inWindow` (its floating window).
   * `onLeave` notes where the reader is before the channel is put away.
   */
  openThreadOr: (
    inWindow: (threadId: string) => void,
    onLeave: () => void
  ) => (threadId: string) => void
  /** From the opened thread back to the channel. */
  closeThread: () => void
  /** From the thread to the channel, and back. */
  toggle: () => void
}

type CallRoom = Pick<
  ConversationRoom,
  'isDirect' | 'listedRoom' | 'mayPost' | 'messages'
>

/** The thread of the ongoing call when the room splits its chat, else null. */
function callThreadOf(isInCall: boolean, room: CallRoom): string | null {
  return splitsCallChat({
    isInCall,
    isDirect: room.isDirect,
    isVoice: room.listedRoom?.isVoice === true,
    mayPost: room.mayPost
  })
    ? findCallThread(room.messages, Date.now())
    : null
}

/**
 * In a call of a channel, its chat goes to a thread of its own (D105); the
 * channel stays a press away.
 *
 * How it works: finds the thread of the ongoing call among the messages
 * (`findCallThread`) when the room splits its chat (`splitsCallChat`), and
 * keeps, in state, the thread for which the user chose the channel instead:
 * a new call thread shows again. A thread opened from the channel shown
 * beside the call takes the column (#962), kept in state while the channel
 * shows; inside Twake Space (`keepsThreadsInWindow`) it keeps its window.
 *
 * Used by: ChatPane (the band, the timeline put away, the footer).
 */
export function useCallThread(
  isInCall: boolean,
  room: CallRoom,
  keepsThreadsInWindow = false
): CallThread {
  const callThreadId = callThreadOf(isInCall, room)
  const [channelShownFor, setChannelShownFor] = useState<string | null>(null)
  const isShown = callThreadId !== null && channelShownFor !== callThreadId
  const opensBeside = callThreadId !== null && !isShown && !keepsThreadsInWindow
  const [opened, setOpened] = useState<string | null>(null)
  const openedThreadId = opensBeside ? opened : null
  return {
    callThreadId,
    isShown,
    openedThreadId,
    isCovered: isShown || openedThreadId !== null,
    openThreadOr: (inWindow, onLeave) =>
      opensBeside
        ? threadId => {
            onLeave()
            setOpened(threadId)
          }
        : inWindow,
    closeThread: () => {
      setOpened(null)
    },
    toggle: () => {
      setOpened(null)
      setChannelShownFor(isShown ? callThreadId : null)
    }
  }
}

/**
 * The start of the band: the title of the call thread, or Back from a
 * thread opened beside the call (#962); the channel is named by the header
 * of the room.
 */
function BandStart({
  callThread,
  onLeave
}: {
  callThread: CallThread
  onLeave: () => void
}): ReactElement | null {
  const { t } = useI18n()
  if (callThread.openedThreadId !== null)
    return (
      <Button
        size="small"
        data-testid="call-thread-back"
        onClick={() => {
          onLeave()
          callThread.closeThread()
        }}
      >
        {t('common.back')}
      </Button>
    )
  return callThread.isShown ? (
    <Typography variant="subtitle2" component="h2">
      {t('call.thread')}
    </Typography>
  ) : null
}

/**
 * The band over the conversation during a call of a channel, to go from the
 * thread of the call to the channel and back, and that thread when it shows.
 * Nothing outside such a call.
 *
 * Used by: ChatPane.
 */
export function CallThreadBand({
  roomId,
  callThread,
  isFramed,
  onLeave,
  onOpenProfile
}: {
  roomId: string
  callThread: CallThread
  /** Inside Twake Space, on the room it framed (D135). */
  isFramed: boolean
  /** Notes where the reader is, before the timeline is put away or back. */
  onLeave: () => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  // Kept while the call lasts, the band mounted: the thread shows it again
  const [problem, setProblem] = useState<string | null>(null)
  const { callThreadId, isShown, isCovered, openedThreadId } = callThread
  if (callThreadId === null) return null
  return (
    <>
      <Stack
        direction="row"
        align="center"
        gap={2}
        // Inside Twake Space the side pane button floats at the right end
        // (D135): the toggle keeps to the start
        justify={isFramed ? 'start' : isCovered ? 'space-between' : 'end'}
        paddingX={2}
        paddingY={1}
      >
        <BandStart callThread={callThread} onLeave={onLeave} />
        <Button
          size="small"
          data-testid="call-thread-toggle"
          onClick={() => {
            app.tracking.trackUiAction({
              name: 'call_channel_shown',
              roomId,
              isShown,
              input: 'pointer'
            })
            onLeave()
            callThread.toggle()
          }}
        >
          {isShown ? t('call.showChannel') : t('call.showThread')}
        </Button>
      </Stack>
      {isCovered ? (
        <ThreadConversation
          // One thread at a time: another one starts afresh
          key={openedThreadId ?? callThreadId}
          roomId={roomId}
          threadId={openedThreadId ?? callThreadId}
          problem={problem}
          onProblem={setProblem}
          onOpenProfile={onOpenProfile}
        />
      ) : null}
    </>
  )
}
