import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { useNavigate } from 'react-router'

import { Camera, DeviceLaptop, Icon, Phone, Sound } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Switch,
  TextField
} from '@linagora/twake-mui'

import { type CallControls, type MeetView } from '@/application/useCases/calls'
import {
  DEFAULT_CALL_CHOICE,
  type CallChoice,
  type CallError,
  type MeetActionError,
  type MediaDevice
} from '@/domain/call'
import { CallInvite } from '@/ds/CallInvite/CallInvite'
import { CallBanner } from '@/ds/CallStage/CallBanner'
import { CallStage, type CallStageControl } from '@/ds/CallStage/CallStage'
import { Stack } from '@/ds/Stack/Stack'
import {
  ClosedCaption,
  HandRaised,
  RecordCircle,
  Transcript,
  Videocam
} from '@/ds/icons'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { syncStateQuery } from './queries'
import { useI18n, type Translate } from './useI18n'

const CHOICE_KEY = 'twake-chat.call-choice'

/** The choice of the last call: microphone only until the user changes it. */
function readChoice(): CallChoice {
  try {
    const raw = localStorage.getItem(CHOICE_KEY)
    return raw
      ? { ...DEFAULT_CALL_CHOICE, ...(JSON.parse(raw) as Partial<CallChoice>) }
      : DEFAULT_CALL_CHOICE
  } catch {
    return DEFAULT_CALL_CHOICE
  }
}

function saveChoice(choice: CallChoice): void {
  try {
    localStorage.setItem(CHOICE_KEY, JSON.stringify(choice))
  } catch {
    // The next call starts from the default again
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
  report: (result: Promise<{ ok: boolean; error?: MeetActionError }>) => void
): CallStageControl[] {
  const isRecording = controls.media.isRecording()
  return [
    ...(meet.canRecord
      ? [
          {
            label: isRecording ? t('call.recordStop') : t('call.record'),
            icon: <Icon icon={RecordCircle} />,
            isPressed: isRecording,
            'data-testid': 'call-record',
            onClick: () => {
              report(controls.toggleRecording('pointer'))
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
            'data-testid': 'call-subtitles',
            onClick: () => {
              if (!meet.isCaptioning) report(controls.startSubtitles('pointer'))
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
            'data-testid': 'call-transcription',
            onClick: () => {
              report(controls.toggleTranscription('pointer'))
            }
          }
        ]
      : []),
    {
      label: hasHandRaised ? t('call.handLower') : t('call.hand'),
      icon: <Icon icon={HandRaised} />,
      isPressed: hasHandRaised,
      'data-testid': 'call-hand',
      onClick: () => {
        report(controls.toggleHand('pointer'))
      }
    }
  ]
}

/** Re-renders on every change of the calls (members, tracks, speakers). */
function useCallUpdates(controls: CallControls | null): void {
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(
    () =>
      controls?.subscribe(() => {
        refresh()
        void queryClient.invalidateQueries({ queryKey: ['call', accountKey] })
      }),
    [controls, queryClient, accountKey]
  )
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
      <IconButton
        aria-label={label}
        title={label}
        data-testid="start-call"
        onClick={() => {
          setIsPreparing(true)
        }}
      >
        <Icon icon={Videocam} size={24} />
      </IconButton>
      {isPreparing ? (
        <PreCallDialog
          roomId={roomId}
          isDirect={isDirect}
          onClose={() => {
            setIsPreparing(false)
          }}
        />
      ) : null}
    </>
  )
}

function PreCallDialog({
  roomId,
  isDirect,
  onClose
}: {
  roomId: string
  isDirect: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [choice, setChoice] = useState(readChoice)
  const [devices, setDevices] = useState<{
    audioInputs: readonly MediaDevice[]
    videoInputs: readonly MediaDevice[]
  }>({ audioInputs: [], videoInputs: [] })
  const [error, setError] = useState<string | null>(null)
  const [isJoining, setIsJoining] = useState(false)

  useEffect(() => {
    void app.callControls?.media.fetchDevices().then(setDevices)
  }, [app])

  const join = async (): Promise<void> => {
    const controls = app.callControls
    if (!controls) return
    setIsJoining(true)
    setError(null)
    saveChoice(choice)
    const result = await controls.join(roomId, choice, isDirect, 'pointer')
    setIsJoining(false)
    if (result.ok) onClose()
    else setError(describeError(result.error, t))
  }

  const select = (
    kind: 'audioInputId' | 'videoInputId',
    list: readonly MediaDevice[],
    label: string
  ): ReactElement | null =>
    list.length > 1 ? (
      <TextField
        select
        size="small"
        label={label}
        value={choice[kind] ?? ''}
        onChange={event => {
          setChoice(current => ({
            ...current,
            [kind]: event.target.value === '' ? null : event.target.value
          }))
        }}
      >
        <MenuItem value="">{t('call.defaultDevice')}</MenuItem>
        {list.map((device, index) => (
          <MenuItem key={device.id} value={device.id}>
            {device.label || `${label} ${String(index + 1)}`}
          </MenuItem>
        ))}
      </TextField>
    ) : null

  return (
    <Dialog open size="small" onClose={onClose} aria-labelledby="call-title">
      <DialogTitle id="call-title">{t('call.prepare')}</DialogTitle>
      <DialogContent>
        <Stack gap={1.5} paddingY={1}>
          <FormControlLabel
            control={
              <Switch
                checked={choice.withMicrophone}
                data-testid="call-microphone-switch"
                onChange={event => {
                  setChoice(current => ({
                    ...current,
                    withMicrophone: event.target.checked
                  }))
                }}
              />
            }
            label={t('call.microphone')}
          />
          {select('audioInputId', devices.audioInputs, t('call.microphone'))}
          <FormControlLabel
            control={
              <Switch
                checked={choice.withCamera}
                data-testid="call-camera-switch"
                onChange={event => {
                  setChoice(current => ({
                    ...current,
                    withCamera: event.target.checked
                  }))
                }}
              />
            }
            label={t('call.camera')}
          />
          {select('videoInputId', devices.videoInputs, t('call.camera'))}
          {error ? (
            <Alert severity="error" role="alert" data-testid="call-error">
              {error}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          disabled={isJoining}
          data-testid="join-call"
          onClick={() => {
            void join()
          }}
        >
          {t('call.go')}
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

/** The call of the room, when the user is in it. */
export function CallView({ roomId }: { roomId: string }): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const controls = app.callControls
  useCallUpdates(controls)
  const { data: members = [] } = useQuery({
    queryKey: ['call', 'names', roomId],
    queryFn: () => app.fetchRoomMembers(roomId)
  })
  const [meetError, setMeetError] = useState<string | null>(null)
  const isInThisCall = controls?.currentRoomId() === roomId
  if (!controls || !isInThisCall) return null
  const tiles = controls.media.tiles()
  const self = tiles.find(tile => tile.isLocal && !tile.isScreen)
  const isSharing = tiles.some(tile => tile.isLocal && tile.isScreen)
  const nameOf = (userId: string): string =>
    members.find(member => member.userId === userId)?.name ?? userId
  const meet = controls.meet()
  const report = (
    result: Promise<{ ok: boolean; error?: MeetActionError }>
  ): void => {
    void (async (): Promise<void> => {
      const outcome = await result
      setMeetError(
        outcome.ok ? null : describeError(outcome.error ?? 'meet_failed', t)
      )
    })()
  }

  return (
    <CallStage
      label={t('call.title')}
      banner={
        // The recording as the call server says it, never as asked (D8); the
        // last two lines of the captions
        <CallBanner
          recordingLabel={
            controls.media.isRecording() ? t('call.recording') : null
          }
          captionsLabel={t('call.captions')}
          captions={controls.media
            .captions()
            .slice(-2)
            .map(caption => ({
              id: caption.id,
              text: `${nameOf(caption.userId)}: ${caption.text}`
            }))}
          error={meetError}
        />
      }
      isEncrypted={controls.isEncrypted()}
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
          label: self?.isMuted ? t('call.unmute') : t('call.mute'),
          icon: <Icon icon={Sound} />,
          isPressed: !self?.isMuted,
          'data-testid': 'call-microphone',
          onClick: () => {
            void controls.toggle('microphone', self?.isMuted ?? true, 'pointer')
          }
        },
        {
          label: self?.hasVideo ? t('call.cameraOff') : t('call.cameraOn'),
          icon: <Icon icon={Camera} />,
          isPressed: self?.hasVideo ?? false,
          'data-testid': 'call-camera',
          onClick: () => {
            void controls.toggle('camera', !self?.hasVideo, 'pointer')
          }
        },
        {
          label: isSharing ? t('call.shareStop') : t('call.share'),
          icon: <Icon icon={DeviceLaptop} />,
          isPressed: isSharing,
          'data-testid': 'call-share',
          onClick: () => {
            void controls.toggle('screen', !isSharing, 'pointer')
          }
        },
        ...(meet
          ? meetControls(
              meet,
              controls,
              self?.hasHandRaised ?? false,
              t,
              report
            )
          : []),
        {
          label: t('call.leave'),
          icon: <Icon icon={Phone} />,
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
 * during another call is a banner, never a dialog over the call.
 */
export function IncomingCallBanner(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const controls = app.callControls
  const navigate = useNavigate()
  useCallUpdates(controls)
  const [declined, setDeclined] = useState<readonly string[]>(readDeclined)
  const { data: ringing = [], isSuccess } = useQuery({
    queryKey: ['call', accountKey, 'incoming'],
    enabled: controls !== null,
    queryFn: () => controls?.fetchIncomingCalls(userId) ?? []
  })
  const { data: rooms = [] } = useQuery({
    queryKey: ['call', accountKey, 'rooms'],
    queryFn: () => app.fetchRoomList()
  })
  // Before the first sync no call is known yet: nothing is forgotten then
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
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
  if (!controls || !roomId) return null
  const name = rooms.find(entry => entry.room.id === roomId)?.room.name ?? ''

  const answer = (): void => {
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    void controls.join(roomId, readChoice(), true, 'pointer')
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
