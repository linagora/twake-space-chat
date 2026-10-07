import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { useNavigate } from 'react-router'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography
} from '@linagora/twake-mui'

import { getTwakeSpace } from '@/app/twakeSpace'
import { type CallControls, type MeetView } from '@/application/useCases/calls'
import {
  DEFAULT_CALL_CHOICE,
  type CallChoice,
  type CallError,
  type MeetActionError
} from '@/domain/call'
import { CallInvite } from '@/ds/CallInvite/CallInvite'
import { CallBanner } from '@/ds/CallStage/CallBanner'
import { CallStage, type CallStageControl } from '@/ds/CallStage/CallStage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'
import {
  CallEnd,
  ClosedCaption,
  HandRaised,
  Mic,
  MicOff,
  RecordCircle,
  ScreenShare,
  StopScreenShare,
  Transcript,
  Videocam,
  VideocamOff
} from '@/ds/icons'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { syncStateQuery } from './queries'
import { useI18n, type Translate } from './useI18n'

/**
 * How a call is joined: without microphone nor camera, asked for once the
 * call shows (CallView); encrypted or not, unless the call going on decided.
 */
export function joinChoice(isEncrypted: boolean): CallChoice {
  return {
    ...DEFAULT_CALL_CHOICE,
    withMicrophone: false,
    withCamera: false,
    isEncrypted
  }
}

const describeError = (
  error: CallError | MeetActionError,
  t: Translate
): string => t(`call.error.${error}`)

/** The controls Meet adds to a call (D30): recording, captions, transcription, hand. */
function meetControls(
  meet: MeetView,
  controls: CallControls,
  hasHandRaised: boolean,
  t: Translate,
  run: (
    id: string,
    result: () => Promise<{ ok: boolean; error?: MeetActionError }>
  ) => void,
  busy: ReadonlySet<string>
): CallStageControl[] {
  const isRecording = controls.media.isRecording()
  return [
    ...(meet.canRecord
      ? [
          {
            label: isRecording ? t('call.recordStop') : t('call.record'),
            icon: <Icon icon={RecordCircle} />,
            isPressed: isRecording,
            isBusy: busy.has('call-record'),
            'data-testid': 'call-record',
            onClick: () => {
              run('call-record', () => controls.toggleRecording('pointer'))
            }
          }
        ]
      : []),
    ...(meet.canCaption
      ? [
          {
            label: meet.isCaptioning
              ? t('call.subtitlesOn')
              : t('call.subtitles'),
            icon: <Icon icon={ClosedCaption} />,
            isPressed: meet.isCaptioning,
            isBusy: busy.has('call-subtitles'),
            'data-testid': 'call-subtitles',
            onClick: () => {
              run('call-subtitles', () => controls.toggleSubtitles('pointer'))
            }
          }
        ]
      : []),
    ...(meet.canTranscribe
      ? [
          {
            label: meet.isTranscribing
              ? t('call.transcriptionStop')
              : t('call.transcription'),
            icon: <Icon icon={Transcript} />,
            isPressed: meet.isTranscribing,
            isBusy: busy.has('call-transcription'),
            'data-testid': 'call-transcription',
            onClick: () => {
              run('call-transcription', () =>
                controls.toggleTranscription('pointer')
              )
            }
          }
        ]
      : []),
    {
      label: hasHandRaised ? t('call.handLower') : t('call.hand'),
      icon: <Icon icon={HandRaised} />,
      isPressed: hasHandRaised,
      isBusy: busy.has('call-hand'),
      'data-testid': 'call-hand',
      onClick: () => {
        run('call-hand', () => controls.toggleHand('pointer'))
      }
    }
  ]
}

/**
 * Re-renders on every change of the calls (members, tracks, speakers); the
 * queries of the calls are fetched again only when someone joins or leaves,
 * not each time someone starts talking.
 */
export function useCallUpdates(controls: CallControls | null): void {
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(() => controls?.subscribe(refresh), [controls])
  useEffect(
    () =>
      controls?.subscribeMembers(() => {
        void queryClient.invalidateQueries({ queryKey: ['call', accountKey] })
      }),
    [controls, queryClient, accountKey]
  )
}

/** The user is in the call of this room, from this device. */
export function useIsInCall(roomId: string): boolean {
  const { app } = useChatApp()
  const controls = app.callControls
  useCallUpdates(controls)
  return controls !== null && controls.currentRoomId() === roomId
}

/**
 * Inside Twake Space (D47), the call takes its whole page: Chat asks it to
 * grow the frame while the user is in the call (`fillPage` of
 * `@linagora/twake-embed`), and gives the page back after.
 */
export function useFullPageCall(roomId: string, isEmbedded: boolean): void {
  const isInCall = useIsInCall(roomId)
  useEffect(() => {
    const space = getTwakeSpace()
    if (!isEmbedded || !isInCall || space === null) return
    space.fillPage(true)
    return () => {
      space.fillPage(false)
    }
  }, [isEmbedded, isInCall])
}

export function useCall(roomId: string): {
  peopleCount: number
  isJoined: boolean
} | null {
  const { app, accountKey } = useChatApp()
  const controls = app.callControls
  useCallUpdates(controls)
  const { data } = useQuery({
    queryKey: ['call', accountKey, 'room', roomId],
    enabled: controls !== null,
    queryFn: () =>
      controls?.fetchCall(roomId) ?? { peopleCount: 0, isJoined: false }
  })
  return controls ? (data ?? { peopleCount: 0, isJoined: false }) : null
}

/**
 * A green banner under the header while a call goes on in the room without
 * the user: who is in it, and « Join the call » through the screen before it.
 */
export function OngoingCallBanner({
  roomId,
  isDirect
}: {
  roomId: string
  isDirect: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const call = useCall(roomId)
  const [isPreparing, setIsPreparing] = useState(false)
  if (!call || call.isJoined || call.peopleCount === 0) return null
  return (
    <>
      <Alert
        severity="success"
        square
        icon={<Icon icon={Videocam} />}
        data-testid="ongoing-call"
        action={
          <Button
            color="inherit"
            data-testid="ongoing-call-join"
            onClick={() => {
              setIsPreparing(true)
            }}
          >
            {t('call.joinTitle')}
          </Button>
        }
      >
        {t('call.ongoing', { smart_count: call.peopleCount })}
      </Alert>
      {isPreparing ? (
        <PreCallDialog
          roomId={roomId}
          isDirect={isDirect}
          isOngoing
          onClose={() => {
            setIsPreparing(false)
          }}
        />
      ) : null}
    </>
  )
}

/** Starts or joins the call of the room, through the screen before it. */
export function CallButton({
  roomId,
  isDirect
}: {
  roomId: string
  isDirect: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const call = useCall(roomId)
  const [isPreparing, setIsPreparing] = useState(false)
  if (!call || call.isJoined) return null
  const label =
    call.peopleCount > 0
      ? t('call.join', { smart_count: call.peopleCount })
      : t('call.start')
  return (
    <>
      <IconAction
        label={label}
        data-testid="start-call"
        onClick={() => {
          setIsPreparing(true)
        }}
      >
        <Icon icon={Videocam} size={24} />
      </IconAction>
      {isPreparing ? (
        <PreCallDialog
          roomId={roomId}
          isDirect={isDirect}
          isOngoing={call.peopleCount > 0}
          onClose={() => {
            setIsPreparing(false)
          }}
        />
      ) : null}
    </>
  )
}

/**
 * Before a call, as two buttons: « Join the call » in the clear, with what
 * Meet does (recording, captions, transcription), or « Encrypt the call »
 * end to end, whose cost the red notice states. Joining a call going on
 * follows the choice of whoever started it. The microphone is asked for once
 * the call shows, not here.
 */
function PreCallDialog({
  roomId,
  isDirect,
  isOngoing,
  onClose
}: {
  roomId: string
  isDirect: boolean
  isOngoing: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [error, setError] = useState<string | null>(null)
  const [isJoining, setIsJoining] = useState(false)

  const join = async (isEncrypted: boolean): Promise<void> => {
    const controls = app.callControls
    if (!controls) return
    setIsJoining(true)
    setError(null)
    const result = await controls.join(
      roomId,
      joinChoice(isEncrypted),
      isDirect,
      'pointer'
    )
    setIsJoining(false)
    if (result.ok) onClose()
    else setError(describeError(result.error, t))
  }

  return (
    <Dialog open size="small" onClose={onClose} aria-labelledby="call-title">
      <Stack direction="row" align="center" justify="space-between">
        <DialogTitle id="call-title">
          {isOngoing ? t('call.joinTitle') : t('call.prepare')}
        </DialogTitle>
        <Stack paddingX={1.5}>
          <IconAction
            label={t('common.close')}
            data-testid="call-dialog-close"
            onClick={onClose}
          >
            <Icon icon={Cross} />
          </IconAction>
        </Stack>
      </Stack>
      <DialogContent>
        <Stack gap={1.5}>
          {isOngoing ? (
            <Typography variant="body2">{t('call.followsChoice')}</Typography>
          ) : (
            <Alert severity="error" data-testid="call-encrypted-warning">
              {t('call.encryptedHint')}
            </Alert>
          )}
          {error ? (
            <Alert severity="error" role="alert" data-testid="call-error">
              {error}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        {isOngoing ? null : (
          <Button
            disabled={isJoining}
            data-testid="call-encrypt"
            onClick={() => {
              void join(true)
            }}
          >
            {t('call.encrypt')}
          </Button>
        )}
        <Button
          variant="contained"
          disabled={isJoining}
          data-testid="join-call"
          onClick={() => {
            // Joining a call going on follows its choice, whatever this says
            void join(false)
          }}
        >
          {t('call.joinTitle')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/** The video of a tile, attached to LiveKit while it is shown. */
function TileVideo({
  controls,
  tileId,
  isLocal
}: {
  controls: CallControls
  tileId: string
  isLocal: boolean
}): ReactElement {
  const element = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = element.current
    return video ? controls.media.attach(tileId, video) : undefined
  }, [controls, tileId])
  // The own picture is silent: no echo of the own voice. A live call has no
  // caption track; its sound plays apart, in hidden audio elements
  // (LiveKitCallMedia); live captions: docs/accessibility.md
  return (
    // eslint-disable-next-line jsx-a11y-x/media-has-caption
    <video ref={element} autoPlay playsInline muted={isLocal} aria-hidden />
  )
}

/**
 * The call of the room, when the user is in it. `fills`: the call takes the
 * place it is given (beside the conversation, on a large screen).
 */
export function CallView({
  roomId,
  fills = false
}: {
  roomId: string
  fills?: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const controls = app.callControls
  useCallUpdates(controls)
  const { data: members = [] } = useQuery({
    queryKey: ['call', 'names', roomId],
    queryFn: () => app.fetchRoomMembers(roomId)
  })
  const [callError, setCallError] = useState<string | null>(null)
  // The controls that wait for the browser or the call server
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const isInThisCall = controls?.currentRoomId() === roomId
  const run = (
    id: string,
    action: () => Promise<{ ok: boolean; error?: CallError | MeetActionError }>
  ): void => {
    if (busy.has(id)) return
    setBusy(current => new Set(current).add(id))
    void (async (): Promise<void> => {
      const outcome = await action()
      setCallError(
        outcome.ok ? null : describeError(outcome.error ?? 'meet_failed', t)
      )
      setBusy(current => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    })()
  }
  /** A change of the own media; a cancelled screen share says nothing. */
  const toggleMedia = (
    id: string,
    kind: 'microphone' | 'camera' | 'screen',
    isOn: boolean
  ): void => {
    run(id, async () =>
      (await controls?.toggle(kind, isOn, 'pointer')) || kind === 'screen'
        ? { ok: true }
        : { ok: false, error: 'media_failed' }
    )
  }
  // The microphone is asked for once the call shows: the browser prompts
  // over the call already there, a refusal is said in it
  const askedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!isInThisCall) {
      askedFor.current = null
      return
    }
    if (askedFor.current === roomId) return
    askedFor.current = roomId
    toggleMedia('call-microphone', 'microphone', true)
  })
  if (!controls || !isInThisCall) return null
  const tiles = controls.media.tiles()
  const self = tiles.find(tile => tile.isLocal && !tile.isScreen)
  const isSharing = tiles.some(tile => tile.isLocal && tile.isScreen)
  const isMuted = self?.isMuted ?? true
  const hasCamera = self?.hasVideo ?? false
  const nameOf = (userId: string): string =>
    members.find(member => member.userId === userId)?.name ?? userId
  const meet = controls.meet()

  return (
    <CallStage
      label={t('call.title')}
      controlsLabel={t('call.controls')}
      banner={
        // The recording as the call server says it, never as asked (D8); the
        // last two lines of the captions
        <CallBanner
          recordingLabel={
            controls.media.isRecording() ? t('call.recording') : null
          }
          captionsLabel={t('call.captions')}
          captions={(meet && !meet.isCaptioning
            ? []
            : controls.media.captions()
          )
            .slice(-2)
            .map(caption => ({
              id: caption.id,
              text: `${nameOf(caption.userId)}: ${caption.text}`
            }))}
          error={callError}
        />
      }
      isEncrypted={controls.isEncrypted()}
      fills={fills}
      tiles={tiles.map(tile => ({
        id: tile.id,
        name: tile.isScreen
          ? t('call.screenOf', { name: nameOf(tile.userId) })
          : tile.isLocal
            ? t('common.you')
            : nameOf(tile.userId),
        video: tile.hasVideo ? (
          <TileVideo
            controls={controls}
            tileId={tile.id}
            isLocal={tile.isLocal}
          />
        ) : null,
        avatar: (
          <PersonAvatar
            name={nameOf(tile.userId)}
            mxcUrl={
              members.find(member => member.userId === tile.userId)
                ?.avatarUrl ?? null
            }
            size={56}
          />
        ),
        isSpeaking: tile.isSpeaking,
        statusLabel:
          [
            tile.isMuted && !tile.isScreen ? t('call.muted') : null,
            tile.hasHandRaised && !tile.isScreen ? t('call.handRaised') : null
          ]
            .filter((label): label is string => label !== null)
            .join(' · ') || null,
        mark:
          tile.hasHandRaised && !tile.isScreen ? (
            <Icon icon={HandRaised} size={16} />
          ) : undefined
      }))}
      controls={[
        {
          // Off: crossed out and red, as in every call app
          // A toggle: its name stays, `aria-pressed` says its state (WAI-ARIA)
          label: t('call.microphone'),
          icon: <Icon icon={isMuted ? MicOff : Mic} />,
          isPressed: !isMuted,
          isDanger: isMuted,
          isBusy: busy.has('call-microphone'),
          'data-testid': 'call-microphone',
          onClick: () => {
            toggleMedia('call-microphone', 'microphone', isMuted)
          }
        },
        {
          label: t('call.camera'),
          icon: <Icon icon={hasCamera ? Videocam : VideocamOff} />,
          isPressed: hasCamera,
          isDanger: !hasCamera,
          isBusy: busy.has('call-camera'),
          'data-testid': 'call-camera',
          onClick: () => {
            toggleMedia('call-camera', 'camera', !hasCamera)
          }
        },
        {
          label: t('call.share'),
          icon: <Icon icon={isSharing ? StopScreenShare : ScreenShare} />,
          isPressed: isSharing,
          isBusy: busy.has('call-share'),
          'data-testid': 'call-share',
          onClick: () => {
            toggleMedia('call-share', 'screen', !isSharing)
          }
        },
        ...(meet
          ? meetControls(
              meet,
              controls,
              self?.hasHandRaised ?? false,
              t,
              run,
              busy
            )
          : []),
        {
          label: t('call.leave'),
          icon: <Icon icon={CallEnd} />,
          isDanger: true,
          'data-testid': 'leave-call',
          onClick: () => {
            void controls.leave('pointer')
          }
        }
      ]}
    />
  )
}

const DECLINED_KEY = 'twake-chat.declined-calls'

/** The rooms whose ring the user declined, kept in the tab until the call ends. */
function readDeclined(): string[] {
  try {
    const stored: unknown = JSON.parse(
      sessionStorage.getItem(DECLINED_KEY) ?? '[]'
    )
    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string')
      : []
  } catch {
    return []
  }
}

function saveDeclined(roomIds: readonly string[]): void {
  try {
    sessionStorage.setItem(DECLINED_KEY, JSON.stringify(roomIds))
  } catch {
    // Kept for this page only: a reload rings again
  }
}

/**
 * « Pierre is calling you »: a call rings until joined or declined. A
 * declined call stays quiet, reload included, until it ends; one that rings
 * during another call is a banner, never a dialog over the call. In « Do
 * not disturb », nothing: the room still says a call goes on.
 */
export function IncomingCallBanner(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const controls = app.callControls
  const navigate = useNavigate()
  useCallUpdates(controls)
  const [declined, setDeclined] = useState<readonly string[]>(readDeclined)
  // Before the first sync no call is known yet: nothing is forgotten then
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // Read again once synced: the calls read before say nothing (the news of
  // the sync and of the calls may come in any order, D19)
  const { data: ringing = [], isSuccess } = useQuery({
    queryKey: ['call', accountKey, 'incoming', syncState === 'ready'],
    enabled: controls !== null,
    queryFn: () => controls?.fetchIncomingCalls(userId) ?? []
  })
  const { doNotDisturb } = useDisplayPreferences()
  const { data: rooms = [] } = useQuery({
    queryKey: ['call', accountKey, 'rooms'],
    queryFn: () => app.fetchRoomList()
  })
  // A call that stopped ringing is forgotten: the next one rings again
  const stillRinging = declined.filter(id => ringing.includes(id))
  const isStale =
    isSuccess &&
    syncState === 'ready' &&
    stillRinging.length !== declined.length
  useEffect(() => {
    if (!isStale) return
    setDeclined(stillRinging)
    saveDeclined(stillRinging)
  }, [isStale, stillRinging])
  const roomId = ringing.find(id => !declined.includes(id))
  if (!controls || !roomId || doNotDisturb) return null
  const name = rooms.find(entry => entry.room.id === roomId)?.room.name ?? ''

  const answer = (): void => {
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    void controls.join(roomId, joinChoice(true), true, 'pointer')
  }
  const decline = (): void => {
    const next = [...declined, roomId]
    setDeclined(next)
    saveDeclined(next)
  }

  // Already in a call: a banner above it, the call stays usable
  if (controls.currentRoomId() !== null) {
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
        {t('call.incoming', { name })}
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
      avatar={<PersonAvatar name={name} mxcUrl={null} size={96} />}
      subtitle={t('call.isCalling')}
      declineLabel={t('call.decline')}
      answerLabel={t('call.answer')}
      onDecline={decline}
      onAnswer={answer}
    />
  )
}
