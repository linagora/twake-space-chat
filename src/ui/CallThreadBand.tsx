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
  callThreadId: string | null
  isShown: boolean
  openedThreadId: string | null
  isCovered: boolean
  openThreadOr: (
    inWindow: (threadId: string) => void,
    onLeave: () => void
  ) => (threadId: string) => void
  closeThread: () => void
  toggle: () => void
}

type CallRoom = Pick<
  ConversationRoom,
  'isDirect' | 'listedRoom' | 'mayPost' | 'messages'
>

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

interface ColumnChoice {
  channelShownFor: string | null
  opened: string | null
}

const NO_CHOICE: ColumnChoice = { channelShownFor: null, opened: null }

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

function backToChannel(
  callThread: CallThread,
  toggle: RefObject<HTMLButtonElement | null>,
  onBack: (() => void) | undefined
): () => void {
  return () => {
    toggle.current?.focus()
    callThread.closeThread()
    onBack?.()
  }
}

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
  isFramed: boolean
  onLeave: () => void
  onBack?: () => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [problem, setProblem] = useState<string | null>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const back = backToChannel(callThread, toggle, onBack)
  const onEscape = useEscapeToChannel(back)
  const { callThreadId, isShown, isCovered, openedThreadId } = callThread
  const column = useTypingIn(openedThreadId)
  if (callThreadId === null) return null
  const thread = (
    <ThreadConversation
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
