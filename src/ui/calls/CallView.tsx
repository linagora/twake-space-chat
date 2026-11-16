import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Alert, Button } from '@linagora/twake-mui'

import { type CallControls, type MeetView } from '@/application/useCases/calls'
import {
  type CallDeviceKind,
  type CallError,
  type MeetActionError,
  shouldMirror
} from '@/domain/call'
import { CallBanner } from '@/ds/CallStage/CallBanner'
import { CallStage, type CallStageControl } from '@/ds/CallStage/CallStage'
import {
  CallEnd,
  ClosedCaption,
  HandRaised,
  Mic,
  MicOff,
  PictureInPicture,
  RecordCircle,
  ScreenShare,
  StopScreenShare,
  Transcript,
  Videocam,
  VideocamOff
} from '@/ds/icons'

import { PersonAvatar } from '../PersonAvatar'
import { useChatApp } from '../chatAppContext'
import { membersQuery } from '../queries'
import { useI18n, type Translate } from '../useI18n'
import { CallDeviceMenu } from './CallDeviceMenu'
import { takeFocusRequest } from './callPlacement'
import { describeCallError, useCallMediaUpdates } from './useCall'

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
  const { isRecording, isTranscribing } = meet
  return [
    ...(meet.canRecord
      ? [
          {
            label: isRecording ? t('call.recordStop') : t('call.record'),
            icon: <Icon icon={RecordCircle} />,
            isPressed: isRecording,
            // Meet runs one recording in a room. In place, not hidden: the
            // other button may just have been pressed, and keeps the focus
            isBusy: busy.has('call-record') || isTranscribing,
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
            label: isTranscribing
              ? t('call.transcriptionStop')
              : t('call.transcription'),
            icon: <Icon icon={Transcript} />,
            isPressed: isTranscribing,
            isBusy: busy.has('call-transcription') || isRecording,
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

const askedMicrophone = new WeakSet<CallControls>()

/**
 * True the first time a call asks: the view is mounted again when the call
 * moves to its window or back, and must not turn a muted microphone on.
 */
function claimMicrophoneAsk(controls: CallControls, roomId: string): boolean {
  if (askedMicrophone.has(controls)) return false
  askedMicrophone.add(controls)
  const stop = controls.subscribe(() => {
    if (controls.currentRoomId() === roomId) return
    askedMicrophone.delete(controls)
    stop()
  })
  return true
}

/** The video of a tile, attached to LiveKit while it is shown. */
function TileVideo({
  controls,
  tileId,
  isLocal,
  isMirrored
}: {
  controls: CallControls
  tileId: string
  isLocal: boolean
  /** The own camera, as in a mirror: never a shared screen. */
  isMirrored: boolean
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
    <video
      ref={element}
      autoPlay
      playsInline
      muted={isLocal}
      aria-hidden
      data-mirrored={isMirrored}
    />
  )
}

/**
 * The call of the room, when the user is in it. `fills`: the call takes the
 * place it is given (beside the conversation, on a large screen; `always`:
 * alone in a small frame too).
 */
export function CallView({
  roomId,
  fills = false,
  onDetach
}: {
  roomId: string
  fills?: boolean | 'always'
  /** Sends the call to its window; absent where it has none. */
  onDetach?: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const controls = app.calls.callControls
  useCallMediaUpdates(controls)
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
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
        outcome.ok ? null : describeCallError(outcome.error ?? 'meet_failed', t)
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
  useEffect(() => {
    if (controls && isInThisCall && claimMicrophoneAsk(controls, roomId)) {
      toggleMedia('call-microphone', 'microphone', true)
    }
  })
  useEffect(() => {
    if (takeFocusRequest()) {
      document.querySelector<HTMLElement>('[data-testid="call-grid"]')?.focus()
    }
  }, [])
  if (!controls || !isInThisCall) return null
  /** Read at each opening: one may have been plugged in since. */
  const loadDeviceMenu =
    (kinds: readonly CallDeviceKind[]) =>
    async (): Promise<(close: () => void) => ReactElement> => {
      const lists = await Promise.all(
        kinds.map(async kind => ({
          kind,
          ...(await controls.media.fetchDevices(kind))
        }))
      )
      // The blur is offered where the browser can process the camera
      const hasBackground =
        kinds.includes('videoinput') &&
        (await controls.media.supportsBackgroundEffect())
      return close => (
        <CallDeviceMenu
          lists={lists}
          background={
            hasBackground
              ? {
                  current: controls.media.backgroundEffect(),
                  onPick: effect => {
                    close()
                    run('call-background', async () =>
                      (await controls.setBackgroundEffect(effect, 'pointer'))
                        ? { ok: true }
                        : { ok: false, error: 'media_failed' }
                    )
                  }
                }
              : undefined
          }
          onPick={(kind, deviceId) => {
            close()
            run('call-device', async () =>
              (await controls.switchDevice(kind, deviceId, 'pointer'))
                ? { ok: true }
                : { ok: false, error: 'media_failed' }
            )
          }}
        />
      )
    }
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
        <>
          {controls.media.isAudioBlocked() ? (
            <Alert
              severity="warning"
              action={
                <Button
                  data-testid="call-enable-sound"
                  onClick={() => {
                    void controls.media.startAudio()
                  }}
                >
                  {t('call.enableSound')}
                </Button>
              }
            >
              {t('call.soundBlocked')}
            </Alert>
          ) : null}
          {/* The recording as the call server says it, never as asked (D8); the
            last two lines of the captions */}
          <CallBanner
            recordingLabel={
              controls.media.recordingMode() ? t('call.recording') : null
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
        </>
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
            isMirrored={shouldMirror(tile)}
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
        isScreen: tile.isScreen,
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
          },
          menu: {
            label: t('call.microphoneOptions'),
            'data-testid': 'call-microphone-menu',
            load: loadDeviceMenu(['audioinput', 'audiooutput'])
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
          },
          menu: {
            label: t('call.cameraOptions'),
            'data-testid': 'call-camera-menu',
            load: loadDeviceMenu(['videoinput'])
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
        ...(onDetach
          ? [
              {
                label: t('call.detach'),
                icon: <Icon icon={PictureInPicture} />,
                'data-testid': 'call-detach',
                onClick: onDetach
              }
            ]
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
