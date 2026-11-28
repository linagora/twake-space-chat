import {
  type KeyboardEventHandler,
  type ReactElement,
  type RefObject,
  useEffect,
  useRef,
  useState
} from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { findCallThread } from '@/domain/call'
import { splitsCallChat } from '@/domain/conversationView'
import { KeyScope } from '@/ds/KeyScope/KeyScope'
import { Stack } from '@/ds/Stack/Stack'
import { isEscapeClaimed, isFreeEscape } from '@/ds/escapeKey'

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

/** What the user chose in the column of a call. */
interface ColumnChoice {
  /** The call thread for which the channel shows instead. */
  channelShownFor: string | null
  /** The thread opened from the channel (#962). */
  opened: string | null
}

const NO_CHOICE: ColumnChoice = { channelShownFor: null, opened: null }

/**
 * The choice of the column, forgotten once the call ends: a call joined
 * again starts on its thread, as any join does (D105).
 *
 * How it works: adjusts the state during the render that sees the call
 * thread go, as React advises for a state reset by a change of props
 * (https://react.dev/learn/you-might-not-need-an-effect), not in an Effect.
 */
function useColumnChoice(
  callThreadId: string | null
): [ColumnChoice, (choice: ColumnChoice) => void] {
  const [choice, setChoice] = useState(NO_CHOICE)
  const [lastCallThreadId, setLastCallThreadId] = useState(callThreadId)
  if (lastCallThreadId !== callThreadId) {
    setLastCallThreadId(callThreadId)
    if (callThreadId === null) setChoice(NO_CHOICE)
  }
  return [choice, setChoice]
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
 * Both choices are forgotten when the call ends (`useColumnChoice`).
 *
 * Used by: ChatPane (the band, the timeline put away, the footer).
 */
export function useCallThread(
  isInCall: boolean,
  room: CallRoom,
  keepsThreadsInWindow = false
): CallThread {
  const callThreadId = callThreadOf(isInCall, room)
  const [choice, setChoice] = useColumnChoice(callThreadId)
  const isShown =
    callThreadId !== null && choice.channelShownFor !== callThreadId
  const opensBeside = callThreadId !== null && !isShown && !keepsThreadsInWindow
  const openedThreadId = opensBeside ? choice.opened : null
  return {
    callThreadId,
    isShown,
    openedThreadId,
    isCovered: isShown || openedThreadId !== null,
    openThreadOr: (inWindow, onLeave) =>
      opensBeside
        ? threadId => {
            onLeave()
            setChoice({ ...choice, opened: threadId })
          }
        : inWindow,
    closeThread: () => {
      setChoice({ ...choice, opened: null })
    },
    toggle: () => {
      setChoice({
        channelShownFor: isShown ? callThreadId : null,
        opened: null
      })
    }
  }
}

/**
 * From the thread opened beside the call back to the channel (#962), by
 * Back or Escape. The place in the channel was noted when the thread opened:
 * nothing is noted here, the channel being put away.
 *
 * How it works: the toggle, which stays, holds the focus, then the thread
 * closes and `onBack` gives the caret to the message field of the room,
 * drawn again with the channel (D762).
 */
function backToChannel(
  callThread: CallThread,
  toggle: RefObject<HTMLButtonElement | null>,
  onBack: (() => void) | undefined
): () => void {
  return () => {
    // Without it the focus, in the thread or on Back, would fall to the page
    toggle.current?.focus()
    callThread.closeThread()
    onBack?.()
  }
}

/**
 * The thread opened beside the call takes the typing when opened with a
 * mouse (D509): its card, put away with the channel, can no longer hold the
 * focus. The call thread, shown by the call and not by the user, never
 * takes it.
 *
 * How it works: an Effect, since the reply field exists only once the thread
 * is drawn; it finds the field in the column the returned ref is put on.
 */
function useTypingIn(
  openedThreadId: string | null
): RefObject<HTMLElement | null> {
  const column = useRef<HTMLElement>(null)
  useEffect(() => {
    if (openedThreadId === null) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    column.current
      ?.querySelector<HTMLElement>('[role="textbox"]')
      ?.focus({ preventScroll: true })
  }, [openedThreadId])
  return column
}

/**
 * Escape pressed inside the thread opened beside the call goes back to the
 * channel, as Back does (#962), once the innermost things took theirs: a
 * menu, a dialog, a list of suggestions, a listener of the page (D762,
 * `isFreeEscape`, `isEscapeClaimed`).
 */
function useEscapeToChannel(
  back: () => void
): KeyboardEventHandler<HTMLElement> {
  return event => {
    if (!isFreeEscape(event.nativeEvent, event.currentTarget)) return
    if (isEscapeClaimed()) return
    event.preventDefault()
    back()
  }
}

/**
 * The start of the band: the title of the call thread, or Back from a
 * thread opened beside the call (#962); the channel is named by the header
 * of the room.
 */
function BandStart({
  callThread,
  back
}: {
  callThread: CallThread
  back: () => void
}): ReactElement | null {
  const { t } = useI18n()
  if (callThread.openedThreadId !== null)
    return (
      <Button size="small" data-testid="call-thread-back" onClick={back}>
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
  onBack,
  onOpenProfile
}: {
  roomId: string
  callThread: CallThread
  /** Inside Twake Space, on the room it framed (D135). */
  isFramed: boolean
  /** Notes where the reader is, before the timeline is put away or back. */
  onLeave: () => void
  /** After Back: the caret to the message field of the room (ChatPane). */
  onBack?: () => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  // Kept while the call lasts, the band mounted: the thread shows it again
  const [problem, setProblem] = useState<string | null>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const back = backToChannel(callThread, toggle, onBack)
  const onEscape = useEscapeToChannel(back)
  const { callThreadId, isShown, isCovered, openedThreadId } = callThread
  const column = useTypingIn(openedThreadId)
  if (callThreadId === null) return null
  const thread = (
    <ThreadConversation
      // One thread at a time: another one starts afresh
      key={openedThreadId ?? callThreadId}
      roomId={roomId}
      threadId={openedThreadId ?? callThreadId}
      problem={problem}
      onProblem={setProblem}
      onOpenProfile={onOpenProfile}
    />
  )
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
        <BandStart callThread={callThread} back={back} />
        <Button
          ref={toggle}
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
      {openedThreadId !== null ? (
        <KeyScope ref={column} onKeyDown={onEscape}>
          {thread}
        </KeyScope>
      ) : isShown ? (
        thread
      ) : null}
    </>
  )
}
