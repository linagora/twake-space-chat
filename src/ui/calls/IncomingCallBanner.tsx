import { useQuery } from '@tanstack/react-query'
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Alert, Button } from '@linagora/twake-mui'

import { type CallControls } from '@/application/useCases/calls'
import { type CallRing } from '@/domain/call'
import { spaceOfRoom } from '@/domain/room'
import { CallInvite } from '@/ds/CallInvite/CallInvite'

import { PersonAvatar } from '../PersonAvatar'
import { useChatApp } from '../chatAppContext'
import { useDisplayPreferences } from '../displayPreferences'
import {
  callQuery,
  chatKeys,
  membersQuery,
  roomListQuery,
  syncStateQuery
} from '../queries'
import { readStringList, writeStringList } from '../storedList'
import { useI18n } from '../useI18n'
import {
  answerAsked,
  askToAnswer,
  cancelAnswerRequest,
  takeAnswerRequest
} from './answerRequest'
import {
  describeCallError,
  joinChoice,
  useCallUpdates,
  useFullPage
} from './useCall'

// One list per account: a room two accounts share rings for each
const declinedKey = (userId: string): string =>
  `twake-chat.declined-calls:${userId}`

interface Calls {
  ringing: readonly string[]
  active: readonly string[]
  rings: readonly CallRing[]
}

const NO_CALLS: Calls = { ringing: [], active: [], rings: [] }

/** A ring ends with no event to say so: read again while one rings. */
const READ_RINGING_EVERY_MS = 5000

const readCalls = async (
  controls: CallControls | null,
  userId: string
): Promise<Calls> =>
  controls
    ? {
        ringing: await controls.fetchIncomingCalls(userId),
        active: await controls.fetchActiveCalls(),
        rings: await controls.fetchRings()
      }
    : NO_CALLS

/**
 * The rooms whose ring the user declined, until the call ends: shared by the
 * tabs and the frames of Twake Space, which all stop ringing at once.
 */
function readDeclined(userId: string): string[] {
  return readStringList(localStorage, declinedKey(userId))
}

/** What the storage holds, undefined when it cannot be read. */
function readStored(userId: string): string | null | undefined {
  try {
    return localStorage.getItem(declinedKey(userId))
  } catch {
    return undefined
  }
}

// One list per account for the whole page, the banner and useIsRinging alike,
// with the stored text it was read from: the same array while that text stays
// (useSyncExternalStore re-renders on a new one), and the page keeps a decline
// its storage refused (only a reload rings again then)
const declinedRooms = new Map<
  string,
  { stored: string | null | undefined; rooms: readonly string[] }
>()
const declinedListeners = new Set<() => void>()

function declinedSnapshot(userId: string): readonly string[] {
  const stored = readStored(userId)
  const kept = declinedRooms.get(userId)
  if (kept && (stored === undefined || stored === kept.stored)) {
    return kept.rooms
  }
  const rooms = stored === undefined ? [] : readDeclined(userId)
  declinedRooms.set(userId, { stored, rooms })
  return rooms
}

// This tab is told by the write, the others by the storage event; the
// snapshot ignores the events of other keys
function subscribeDeclined(onChange: () => void): () => void {
  declinedListeners.add(onChange)
  window.addEventListener('storage', onChange)
  return () => {
    declinedListeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

function saveDeclined(userId: string, roomIds: readonly string[]): void {
  writeStringList(localStorage, declinedKey(userId), roomIds)
  declinedRooms.set(userId, { stored: readStored(userId), rooms: roomIds })
  declinedListeners.forEach(onChange => {
    onChange()
  })
}

/**
 * The rooms declined by the user, the same reading in every component of
 * the page: subscribes with useSyncExternalStore to the writes of this tab
 * and to the storage events of the others.
 */
function useDeclined(userId: string): readonly string[] {
  return useSyncExternalStore(subscribeDeclined, () => declinedSnapshot(userId))
}

/**
 * Whether a call rings for the user: not declined, not the one they are in,
 * and not in « Do not disturb ». The same reading as the banner's.
 */
export function useIsRinging(): boolean {
  const { app, accountKey, userId } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  const declined = useDeclined(userId)
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- as in the banner
  const { data: { ringing } = NO_CALLS } = useQuery({
    queryKey: chatKeys.incomingCalls(accountKey, syncState === 'ready'),
    enabled: controls !== null,
    queryFn: () => readCalls(controls, userId)
  })
  const { doNotDisturb } = useDisplayPreferences()
  return (
    !doNotDisturb &&
    ringing.some(
      id => !declined.includes(id) && id !== controls?.currentRoomId()
    )
  )
}

/**
 * « Pierre is calling you » (« … in General » for a group, D134): a call
 * rings until joined or declined. A
 * declined call stays quiet, reload included, until it ends; one that rings
 * during another call is a banner, never a dialog over the call. In « Do
 * not disturb », nothing: the room still says a call goes on.
 */
export function IncomingCallBanner({
  isEmbedded = false,
  onAnswer
}: {
  /**
   * In the frame of Twake Space (D110): the ring takes the page of Space,
   * and the call is answered in place, the room shown stays.
   */
  isEmbedded?: boolean
  /**
   * For an account not on screen (D373): puts it on screen at the room,
   * whose ring then answers there.
   */
  onAnswer?: (roomId: string) => void
} = {}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const controls = app.calls.callControls
  const navigate = useNavigate()
  useCallUpdates(controls)
  // Declined here, or in another tab or frame
  const declined = useDeclined(userId)
  // Before the first sync no call is known yet: nothing is forgotten then
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // Read again once synced: the calls read before say nothing (the news of
  // the sync and of the calls may come in any order, D19)
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- controls comes from app, which accountKey already names; userId is the account's
  const { data: { ringing, active, rings } = NO_CALLS, isSuccess } = useQuery({
    queryKey: chatKeys.incomingCalls(accountKey, syncState === 'ready'),
    enabled: controls !== null,
    queryFn: () => readCalls(controls, userId),
    refetchInterval: query =>
      (query.state.data?.ringing.length ?? 0) > 0
        ? READ_RINGING_EVERY_MS
        : false
  })
  const { doNotDisturb } = useDisplayPreferences()
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  // A call that ended is forgotten: the next one rings again. Not before:
  // left while others stay, it would ring again in the other pages. An Effect:
  // the write tells the other components, never during a render
  useEffect(() => {
    if (!isSuccess || syncState !== 'ready') return
    const stillOn = declined.filter(id => active.includes(id))
    if (stillOn.length !== declined.length) saveDeclined(userId, stillOn)
  }, [declined, active, isSuccess, syncState, userId])
  // Answered: the ring stops at once, the call takes seconds to connect
  const [answering, setAnswering] = useState<string | null>(null)
  const [answerError, setAnswerError] = useState<string | null>(null)
  const isInCall = (controls?.currentRoomId() ?? null) !== null
  // The one the user answered from its notification comes first: that click
  // holds over a mark left by a tab closed during the call
  const asked = answerAsked(userId)
  // The call the user is in rings no more, before the sync says so. The one
  // being answered stays, marked declined only to quiet the other pages
  const stillRings = (id: string): boolean =>
    (id === asked || id === answering || !declined.includes(id)) &&
    id !== controls?.currentRoomId()
  const roomId =
    ringing.find(id => id === asked && stillRings(id)) ??
    ringing.find(stillRings)
  const ringingRoom = rooms.find(entry => entry.room.id === roomId)?.room
  // A group says who calls, and where: the first other one in the call
  const isGroup = ringingRoom !== undefined && ringingRoom.kind !== 'direct'
  const { data: call, isPending: isCallPending } = useQuery({
    ...callQuery(app, accountKey, roomId ?? ''),
    enabled: controls !== null && isGroup
  })
  const { data: members = [] } = useQuery({
    ...membersQuery(app, accountKey, roomId ?? ''),
    enabled: isGroup
  })
  const callerId = call?.members.find(
    member => member.userId !== userId
  )?.userId
  const caller = members.find(member => member.userId === callerId)
  const roomName = ringingRoom?.name ?? ''
  const name = isGroup ? (caller?.name ?? callerId ?? roomName) : roomName
  const inRoom = isGroup && name !== roomName
  // Its space, which Twake Space opens on a click on the notification
  const spaceId = ringingRoom ? spaceOfRoom(ringingRoom) : undefined
  // The ring, and a notification of the system when the app is not looked
  // at (D106), until the call is answered, declined or over
  // A group waits for its caller, not to ring twice
  const ringingRoomId =
    controls &&
    !doNotDisturb &&
    roomId !== answering &&
    !(isGroup && isCallPending)
      ? roomId
      : undefined
  const title = useRef(name)
  title.current = name
  const body = useRef('')
  body.current = inRoom
    ? t('call.isCallingIn', { room: roomName })
    : t('call.isCalling')
  const space = useRef(spaceId)
  space.current = spaceId
  const ring = useRef<CallRing | undefined>(undefined)
  ring.current = rings.find(entry => entry.roomId === roomId)
  useEffect(() => {
    if (!ringingRoomId) return undefined
    return app.notifications.tellIncomingCall({
      roomId: ringingRoomId,
      ...(space.current === undefined ? {} : { spaceId: space.current }),
      title: title.current || t('app.title'),
      body: body.current,
      answerLabel: t('call.joinTitle'),
      declineLabel: t('call.decline'),
      ...(ring.current === undefined
        ? {}
        : {
            ring: {
              eventId: ring.current.eventId,
              until: ring.current.until
            }
          }),
      isOnScreen: document.visibilityState === 'visible' && document.hasFocus(),
      isInCall
    })
  }, [app, ringingRoomId, isInCall, t])
  useFullPage(isEmbedded && ringingRoomId !== undefined)
  // Answered from a notification or another account: the ring of this one
  // answers, once its room says whether it is a direct call. The request comes
  // with a navigation, which renders this banner again
  const answerOnArrival = useRef<() => void>(() => undefined)
  const { key: navigation } = useLocation()
  const isRoomKnown = ringingRoom !== undefined
  useEffect(() => {
    if (
      !onAnswer &&
      roomId &&
      isRoomKnown &&
      takeAnswerRequest(roomId, userId)
    ) {
      answerOnArrival.current()
    }
  }, [roomId, isRoomKnown, onAnswer, userId, navigation])
  // Synced, and that ring is over: the next call rings, it was not clicked on
  const isAskedOver =
    !onAnswer &&
    asked !== null &&
    isSuccess &&
    syncState === 'ready' &&
    !ringing.some(id => id === asked && stillRings(id))
  useEffect(() => {
    if (isAskedOver) cancelAnswerRequest()
  }, [isAskedOver])
  // That ring is over: its failure says nothing of the next one
  useEffect(() => {
    if (!roomId) setAnswerError(null)
  }, [roomId])
  if (!controls || !roomId) return null

  const answer = (): void => {
    if (onAnswer) {
      askToAnswer(roomId, userId)
      onAnswer(roomId)
      return
    }
    // The other tabs and frames go quiet first, or one of them takes the
    // ring over while this one connects (D108); this one shows « connecting »
    // until answering is over, then forgets the ring (ended or answered)
    setAnswering(roomId)
    saveDeclined(userId, [...declined, roomId])
    if (!isEmbedded) void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    setAnswerError(null)
    void (async () => {
      try {
        // Ended before the click: answering would start a call of its own,
        // ringing everyone
        if ((await controls.fetchCall(roomId)).peopleCount === 0) return
        const result = await controls.join(
          roomId,
          joinChoice(),
          ringingRoom?.kind === 'direct',
          'pointer'
        )
        if (!result.ok) {
          // The others ring again: the call was not answered
          saveDeclined(
            userId,
            declinedSnapshot(userId).filter(id => id !== roomId)
          )
          setAnswerError(describeCallError(result.error, t))
        }
      } finally {
        setAnswering(null)
      }
    })()
  }
  answerOnArrival.current = answer
  // Silent, but a click of the user on the notification still answers (the
  // push worker shows it, and knows nothing of this setting), and says how it
  // goes
  if (doNotDisturb && roomId !== answering && answerError === null) return null
  const decline = (): void => {
    setAnswerError(null)
    saveDeclined(userId, [...declined, roomId])
    // The caller is told when it can be: declined here in any case
    void controls.decline(roomId, 'pointer').catch(() => undefined)
  }

  // Already in a call: a banner above it, the call stays usable
  if (isInCall) {
    return (
      <Alert
        severity="info"
        role="alert"
        data-testid="incoming-call"
        action={
          <>
            <Button data-testid="decline-call" onClick={decline}>
              {t('call.decline')}
            </Button>
            <Button
              variant="contained"
              data-testid="answer-call"
              onClick={answer}
            >
              {t('call.answer')}
            </Button>
          </>
        }
      >
        {inRoom
          ? t('call.incomingIn', { name, room: roomName })
          : t('call.incoming', { name })}
      </Alert>
    )
  }

  // Centred over the app, as a phone rings: hard to miss
  return (
    <CallInvite
      open
      data-testid="incoming-call"
      answerTestId="answer-call"
      declineTestId="decline-call"
      name={name}
      avatar={
        <PersonAvatar
          name={name}
          mxcUrl={inRoom ? (caller?.avatarUrl ?? null) : null}
          size={96}
        />
      }
      subtitle={
        answerError ??
        (roomId === answering ? t('call.connecting') : body.current)
      }
      isAnswering={roomId === answering}
      declineLabel={t('call.decline')}
      answerLabel={t('call.answer')}
      onDecline={decline}
      onAnswer={answer}
    />
  )
}
