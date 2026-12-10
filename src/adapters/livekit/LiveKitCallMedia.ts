import {
  BaseKeyProvider,
  createKeyMaterialFromBuffer,
  DisconnectReason,
  Room,
  RoomEvent,
  supportsAudioOutputSelection,
  Track,
  type LocalVideoTrack,
  type Participant,
  type RemoteTrack,
  type RoomOptions,
  type TextStreamReader
} from 'livekit-client'

import {
  type CallMedia,
  type CameraPreviewHandle
} from '@/application/ports/CallMedia'
import { type CallServer } from '@/application/ports/Calls'
import {
  type CallBackgroundEffect,
  type CallCaption,
  type CallChoice,
  type CallDeviceKind,
  type CallDevices,
  type CallTile,
  currentDeviceId,
  recordingModeOf,
  type RecordingMode
} from '@/domain/call'
import { STORAGE_KEYS } from '@/domain/extensions'
import { type Result } from '@/domain/result'

import {
  keepBackgroundEffect,
  readBackgroundEffect
} from './background/backgroundChoice'
import {
  applyBackgroundEffect,
  type CameraPreview,
  loadProcessors,
  openCameraPreview
} from './cameraPreview'
import { newE2eeWorker } from './e2eeWorker'

/** The effect kept, on the camera of the room (none without one). */
function applyToCamera(
  room: Room,
  effect: CallBackgroundEffect
): Promise<void> {
  const track = room.localParticipant.getTrackPublication(Track.Source.Camera)
    ?.track as LocalVideoTrack | undefined
  return track ? applyBackgroundEffect(track, effect) : Promise.resolve()
}

/** A blur that cannot start leaves the camera clear: the call goes on. */
async function applyBackgroundEffectOrClear(room: Room): Promise<void> {
  const effect = readBackgroundEffect()
  if (effect === 'none') return
  try {
    await applyToCamera(room, effect)
    // eslint-disable-next-line no-restricted-syntax -- expected: a model or a browser that cannot process the camera
  } catch {
    // The picture stays as the camera gives it
  }
}

/** How many lines of captions are kept: the last ones, the screen shows two. */
const TRANSCRIPTION_TOPIC = 'lk.transcription'
const CAPTIONS_KEPT = 10
/** The attribute Meet sets on a participant who raised their hand (a date). */
const HAND_RAISED_ATTRIBUTE = 'handRaisedAt'

/** The token service names a LiveKit participant `<user id>:<device id>`. */
function userIdOf(identity: string): string {
  const cut = identity.lastIndexOf(':')
  return cut > identity.indexOf(':') ? identity.slice(0, cut) : identity
}

const SCREEN_SUFFIX = '#screen'

/**
 * Keeps the id of a device and its name, for a browser that changes the ids.
 * In this browser, not in the account: an id holds for this browser and this
 * site alone. Blocked storage or no list: the next call starts on the defaults.
 */
async function rememberDevice(
  kind: CallDeviceKind,
  deviceId: string
): Promise<void> {
  try {
    const devices = await Room.getLocalDevices(kind, false)
    const label = devices.find(device => device.deviceId === deviceId)?.label
    localStorage.setItem(
      STORAGE_KEYS.callDevice + kind,
      JSON.stringify({ id: deviceId, label })
    )
    // eslint-disable-next-line no-restricted-syntax -- expected: blocked storage or no list only loses the choice
  } catch {
    // Nothing kept
  }
}

/**
 * The id of the device remembered, when still there: an exact id fails on one
 * unplugged since, and a plain id is a wish the browser may ignore (D573). Asks
 * for no permission: without one the browser hides the devices, and the call
 * starts on the default one.
 */
async function rememberedDevice(
  kind: CallDeviceKind
): Promise<string | undefined> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.callDevice + kind)
    if (!raw) return undefined
    const { id, label } = JSON.parse(raw) as { id?: string; label?: string }
    const devices = await Room.getLocalDevices(kind, false)
    const device =
      devices.find(({ deviceId }) => deviceId === id) ??
      devices.find(known => label && known.label === label)
    return device?.deviceId
    // eslint-disable-next-line no-restricted-syntax -- expected: blocked storage or a damaged value reads as no choice
  } catch {
    return undefined
  }
}

/** Set on the room, not on the first track: a camera turned on later uses it. */
async function rememberedDevices(): Promise<RoomOptions> {
  const [audioInput, videoInput, audioOutput] = await Promise.all([
    rememberedDevice('audioinput'),
    rememberedDevice('videoinput'),
    rememberedDevice('audiooutput')
  ])
  const exactly = (
    deviceId: string | undefined
  ): { deviceId?: { exact: string } } =>
    deviceId ? { deviceId: { exact: deviceId } } : {}
  return {
    audioCaptureDefaults: exactly(audioInput),
    videoCaptureDefaults: exactly(videoInput),
    audioOutput: audioOutput ? { deviceId: audioOutput } : {}
  }
}

/** One key per participant, as MatrixRTC shares them (no ratchet). */
class MatrixKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ ratchetWindowSize: 0, keyringSize: 256 })
  }

  async setMatrixKey(
    key: Uint8Array,
    index: number,
    participantId: string
  ): Promise<void> {
    this.onSetEncryptionKey(
      await createKeyMaterialFromBuffer(new Uint8Array(key).buffer),
      participantId,
      index
    )
  }
}

/**
 * LiveKit stops an input before it opens the new device: a device it could
 * not open leaves the track dead, and still shown as on. Back to the one in
 * use, or off, as it really is.
 */
async function recoverInput(
  room: Room,
  kind: CallDeviceKind,
  previousId: string | undefined
): Promise<void> {
  if (kind === 'audiooutput') return
  const isBack =
    previousId !== undefined &&
    (await room.switchActiveDevice(kind, previousId).then(
      () => true,
      () => false
    ))
  if (isBack) return
  if (kind === 'audioinput')
    await room.localParticipant.setMicrophoneEnabled(false)
  else await room.localParticipant.setCameraEnabled(false)
}

async function openInputs(room: Room, choice: CallChoice): Promise<void> {
  if (choice.withMicrophone) {
    await room.localParticipant.setMicrophoneEnabled(true)
  }
  if (choice.withCamera) {
    await room.localParticipant.setCameraEnabled(true)
    await applyBackgroundEffectOrClear(room)
  }
}

/**
 * The media of a call through LiveKit (livekit-client). The sound of the
 * others plays by itself, in hidden audio elements; video goes where the
 * screens attach it.
 */
export class LiveKitCallMedia implements CallMedia {
  #room: Room | null = null
  readonly #listeners = new Set<() => void>()
  readonly #disconnectListeners = new Set<(reason: string) => void>()
  readonly #audio = new Map<string, HTMLMediaElement>()
  #keyProvider: MatrixKeyProvider | null = null
  /**
   * The worker of `#room`, ours to end: LiveKit leaves it running. Set with the
   * room: a leave during a connection must not take it from that connection.
   */
  #e2eeWorker: Worker | null = null
  /** Keys that came before the room: set once it exists. */
  #pendingKeys: [Uint8Array, number, string][] = []
  #captions: CallCaption[] = []
  /** The camera of the screen before a call, one at a time. */
  #preview: CameraPreview | null = null
  /** Counts the previews asked: only the latest may stay open. */
  #previewsAsked = 0

  setMediaKey(key: Uint8Array, index: number, participantId: string): void {
    if (!this.#keyProvider) {
      this.#pendingKeys.push([key, index, participantId])
      return
    }
    void this.#keyProvider.setMatrixKey(key, index, participantId)
  }

  async connect(
    server: CallServer,
    choice: CallChoice
  ): Promise<Result<'media_failed' | 'connection_failed'>> {
    await this.disconnect()
    const keyProvider = server.isEncrypted ? new MatrixKeyProvider() : null
    this.#keyProvider = keyProvider
    const worker = keyProvider ? newE2eeWorker() : null
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      ...(await rememberedDevices()),
      ...(keyProvider &&
        worker && {
          // oxlint-disable-next-line typescript/no-deprecated -- `encryption` also encrypts the data channel: a change of the call, not of the lint
          e2ee: { keyProvider, worker }
        })
    })
    for (const [key, index, participantId] of this.#pendingKeys) {
      void keyProvider?.setMatrixKey(key, index, participantId)
    }
    this.#pendingKeys = []
    this.#listen(room)
    try {
      if (keyProvider) await room.setE2EEEnabled(true)
      await room.connect(server.url, server.token)
    } catch {
      worker?.terminate()
      return { ok: false, error: 'connection_failed' }
    }
    this.#room = room
    this.#e2eeWorker = worker
    try {
      await openInputs(room, choice)
    } catch {
      await this.disconnect()
      return { ok: false, error: 'media_failed' }
    }
    this.#notify()
    return { ok: true }
  }

  /** Redraws on what happens in the room; plays the audio of the others. */
  #listen(room: Room): void {
    const notify = (): void => {
      this.#notify()
    }
    for (const event of [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ActiveSpeakersChanged,
      RoomEvent.Disconnected,
      // What Meet does in the call (D30): the recording, the raised hands
      RoomEvent.RecordingStatusChanged,
      RoomEvent.RoomMetadataChanged,
      RoomEvent.AudioPlaybackStatusChanged,
      RoomEvent.ParticipantAttributesChanged
    ]) {
      room.on(event, notify)
    }
    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (reason === DisconnectReason.CLIENT_INITIATED) return
      const name = reason === undefined ? 'UNKNOWN' : DisconnectReason[reason]
      this.#disconnectListeners.forEach(listener => {
        listener(name)
      })
    })
    room.registerTextStreamHandler(TRANSCRIPTION_TOPIC, (reader, sender) => {
      void this.#readTranscription(reader, sender.identity)
    })
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return
      const element = track.attach()
      element.hidden = true
      document.body.append(element)
      this.#audio.set(track.sid ?? '', element)
    })
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return
      track.detach().forEach(element => {
        element.remove()
      })
      this.#audio.delete(track.sid ?? '')
    })
  }

  async disconnect(): Promise<void> {
    const room = this.#room
    const worker = this.#e2eeWorker
    this.#room = null
    this.#e2eeWorker = null
    this.#keyProvider = null
    this.#captions = []
    this.#audio.forEach(element => {
      element.remove()
    })
    this.#audio.clear()
    try {
      if (room) await room.disconnect()
    } finally {
      worker?.terminate()
    }
    this.#notify()
  }

  isAudioBlocked(): boolean {
    return this.#room ? !this.#room.canPlaybackAudio : false
  }

  async startAudio(): Promise<void> {
    // eslint-disable-next-line no-restricted-syntax -- expected: the browser decides, nothing to report
    await this.#room?.startAudio().catch(() => undefined)
  }

  setMicrophone(isOn: boolean): Promise<boolean> {
    return this.#change(room =>
      room.localParticipant.setMicrophoneEnabled(isOn)
    )
  }

  setCamera(isOn: boolean): Promise<boolean> {
    return this.#change(async room => {
      await room.localParticipant.setCameraEnabled(isOn)
      if (isOn) await applyBackgroundEffectOrClear(room)
    })
  }

  async supportsBackgroundEffect(): Promise<boolean> {
    return (await loadProcessors()).isBackgroundSupported()
  }

  backgroundEffect(): CallBackgroundEffect {
    return readBackgroundEffect()
  }

  async setBackgroundEffect(effect: CallBackgroundEffect): Promise<boolean> {
    if (!(await this.supportsBackgroundEffect())) return false
    try {
      if (this.#room) await applyToCamera(this.#room, effect)
      if (this.#preview && !this.#preview.isClosed) {
        await applyBackgroundEffect(this.#preview.track, effect)
      }
      // eslint-disable-next-line no-restricted-syntax -- expected: a model or a browser that cannot process the camera
    } catch {
      return false
    }
    keepBackgroundEffect(effect)
    return true
  }

  async openCameraPreview(
    deviceId?: string
  ): Promise<CameraPreviewHandle | null> {
    const asked = ++this.#previewsAsked
    const preview = await openCameraPreview(deviceId)
    // A camera that answers after a later one was asked goes out: the latest stays
    if (asked !== this.#previewsAsked) {
      preview?.close()
      return preview
    }
    if (preview) {
      this.#preview?.close()
      this.#preview = preview
    }
    return preview
  }

  setScreenShare(isOn: boolean): Promise<boolean> {
    // Cancelled by the user, or refused by the browser: false
    return this.#change(room =>
      room.localParticipant.setScreenShareEnabled(isOn, { audio: true })
    )
  }

  /** A change of the own media: false when the browser refused it. */
  async #change(run: (room: Room) => Promise<unknown>): Promise<boolean> {
    const room = this.#room
    if (!room) return false
    try {
      await run(room)
      return true
    } catch {
      return false
    } finally {
      this.#notify()
    }
  }

  /** Before a call, the active device is the one the call will open (D573). */
  async fetchDevices(kind: CallDeviceKind): Promise<CallDevices> {
    if (kind === 'audiooutput' && !supportsAudioOutputSelection()) {
      return { devices: [], activeId: null }
    }
    try {
      // A device without an id: its permission is missing, it cannot be chosen
      const devices = (await Room.getLocalDevices(kind))
        .filter(device => device.deviceId !== '')
        .map(device => ({ id: device.deviceId, label: device.label }))
      const activeId =
        this.#room?.getActiveDevice(kind) ??
        (await rememberedDevice(kind)) ??
        null
      return { devices, activeId: currentDeviceId(devices, activeId) }
    } catch {
      return { devices: [], activeId: null }
    }
  }

  switchDevice(kind: CallDeviceKind, deviceId: string): Promise<boolean> {
    // Only a throw is a failure: the boolean it answers compares ids, and a
    // browser may give another id to the default device
    return this.#change(async room => {
      const previousId = room.getActiveDevice(kind)
      try {
        await room.switchActiveDevice(kind, deviceId)
      } catch (error) {
        await recoverInput(room, kind, previousId)
        throw error
      }
      await rememberDevice(kind, deviceId)
    })
  }

  tiles(): readonly CallTile[] {
    const room = this.#room
    if (!room) return []
    const tilesOf = (
      participant: Participant,
      isLocal: boolean
    ): CallTile[] => {
      const camera = participant.getTrackPublication(Track.Source.Camera)
      const screen = participant.getTrackPublication(Track.Source.ScreenShare)
      const person: CallTile = {
        id: participant.identity,
        userId: userIdOf(participant.identity),
        isLocal,
        isScreen: false,
        hasVideo: camera !== undefined && !camera.isMuted && !!camera.track,
        isMuted: !participant.isMicrophoneEnabled,
        isSpeaking: participant.isSpeaking,
        hasHandRaised: Boolean(participant.attributes[HAND_RAISED_ATTRIBUTE]),
        facingMode: isLocal
          ? ((camera?.track?.mediaStreamTrack.getSettings().facingMode as
              'user' | 'environment' | undefined) ?? null)
          : null
      }
      return screen?.track
        ? [
            person,
            {
              ...person,
              id: participant.identity + SCREEN_SUFFIX,
              isScreen: true,
              hasVideo: true
            }
          ]
        : [person]
    }
    return [
      ...tilesOf(room.localParticipant, true),
      ...[...room.remoteParticipants.values()].flatMap(participant =>
        tilesOf(participant, false)
      )
    ]
  }

  attach(tileId: string, element: HTMLMediaElement): () => void {
    const room = this.#room
    if (!room) return () => undefined
    const isScreen = tileId.endsWith(SCREEN_SUFFIX)
    const identity = isScreen ? tileId.slice(0, -SCREEN_SUFFIX.length) : tileId
    const participant =
      room.localParticipant.identity === identity
        ? room.localParticipant
        : room.remoteParticipants.get(identity)
    const track = participant?.getTrackPublication(
      isScreen ? Track.Source.ScreenShare : Track.Source.Camera
    )?.track
    if (!track) return () => undefined
    track.attach(element)
    return () => {
      track.detach(element)
    }
  }

  recordingMode(): RecordingMode | null {
    const room = this.#room
    return recordingModeOf(room?.isRecording ?? false, room?.metadata)
  }

  captions(): readonly CallCaption[] {
    return this.#captions
  }

  subscribeDisconnected(listener: (reason: string) => void): () => void {
    this.#disconnectListeners.add(listener)
    return () => {
      this.#disconnectListeners.delete(listener)
    }
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /**
   * A transcription is a text stream of the `lk.transcription` topic: one
   * segment (`lk.segment_id`), its text growing chunk by chunk. A stream for a
   * segment already shown replaces it. `lk.transcription_final` says the
   * segment is done; without it the close of the stream does.
   */
  async #readTranscription(
    reader: TextStreamReader,
    identity: string
  ): Promise<void> {
    const attributes = (): Record<string, string> =>
      reader.info.attributes ?? {}
    const id = attributes()['lk.segment_id'] ?? reader.info.id
    let text = ''
    try {
      for await (const chunk of reader) {
        text += chunk
        this.#addCaption(
          id,
          identity,
          text,
          attributes()['lk.transcription_final'] === 'true'
        )
      }
    } catch (error) {
      // The stream broke: what was read stays as the last version.
      console.warn('[calls] Caption stream broke', error)
    }
    this.#addCaption(
      id,
      identity,
      text,
      attributes()['lk.transcription_final'] !== 'false'
    )
  }

  /** A segment comes several times while it is spoken: the last version wins. */
  #addCaption(
    id: string,
    identity: string,
    text: string,
    isFinal: boolean
  ): void {
    this.#captions = [
      ...this.#captions.filter(caption => caption.id !== id),
      { id, userId: userIdOf(identity), text, isFinal }
    ].slice(-CAPTIONS_KEPT)
    this.#notify()
  }

  #notify(): void {
    this.#listeners.forEach(listener => {
      listener()
    })
  }
}
