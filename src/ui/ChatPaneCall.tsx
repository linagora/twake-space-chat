import { type ReactElement, useState } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { findCallThread } from '@/domain/call'
import { splitsCallChat } from '@/domain/conversationView'
import { Stack } from '@/ds/Stack/Stack'

import { ThreadConversation } from './ThreadConversation'
import { detachCall } from './calls/callPlacement'
import { useChatApp } from './chatAppContext'
import { CallView } from './lazyPanels'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'

/**
 * The call of the room, in its place of the CallLayout; nothing without one.
 * A room without a call mounts no call view (its own chunk).
 *
 * Used by: ChatPane (the `call` of its CallLayout).
 */
export function ChatPaneCall({
  roomId,
  isInCall,
  isEmbedded
}: {
  roomId: string
  isInCall: boolean
  isEmbedded: boolean
}): ReactElement | null {
  const { app } = useChatApp()
  if (!isInCall) return null
  return (
    <CallView
      roomId={roomId}
      fills={isEmbedded ? 'always' : true}
      onDetach={
        isEmbedded
          ? undefined
          : () => {
              app.tracking.trackUiAction({
                name: 'call_window_changed',
                roomId,
                change: 'detached',
                input: 'pointer'
              })
              detachCall(roomId)
            }
      }
    />
  )
}

interface CallThread {
  /** The thread of the ongoing call, null outside a call of a channel. */
  callThreadId: string | null
  /** The thread shows in place of the channel. */
  isShown: boolean
  /** From the thread to the channel, and back. */
  toggle: () => void
}

/**
 * In a call of a channel, its chat goes to a thread of its own (D105); the
 * channel stays a press away.
 *
 * How it works: finds the thread of the ongoing call among the messages
 * (`findCallThread`) when the room splits its chat (`splitsCallChat`), and
 * keeps, in state, the thread for which the user chose the channel instead:
 * a new call thread shows again.
 *
 * Used by: ChatPane (the band, the timeline put away, the footer).
 */
export function useCallThread(
  isInCall: boolean,
  room: Pick<
    ConversationRoom,
    'isDirect' | 'listedRoom' | 'mayPost' | 'messages'
  >
): CallThread {
  const callThreadId = splitsCallChat({
    isInCall,
    isDirect: room.isDirect,
    isVoice: room.listedRoom?.isVoice === true,
    mayPost: room.mayPost
  })
    ? findCallThread(room.messages, Date.now())
    : null
  const [channelShownFor, setChannelShownFor] = useState<string | null>(null)
  const isShown = callThreadId !== null && channelShownFor !== callThreadId
  return {
    callThreadId,
    isShown,
    toggle: () => {
      setChannelShownFor(isShown ? callThreadId : null)
    }
  }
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
  const { callThreadId, isShown } = callThread
  if (callThreadId === null) return null
  return (
    <>
      <Stack
        direction="row"
        align="center"
        gap={2}
        // Inside Twake Space the side pane button floats at the right end
        // (D135): the toggle keeps to the start
        justify={isFramed ? 'start' : isShown ? 'space-between' : 'end'}
        paddingX={2}
        paddingY={1}
      >
        {/* The channel is named by the header of the room */}
        {isShown ? (
          <Typography variant="subtitle2" component="h2">
            {t('call.thread')}
          </Typography>
        ) : null}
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
      {isShown ? (
        <ThreadConversation
          roomId={roomId}
          threadId={callThreadId}
          problem={problem}
          onProblem={setProblem}
          onOpenProfile={onOpenProfile}
        />
      ) : null}
    </>
  )
}
