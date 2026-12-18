import {
  type CallMedia,
  type CameraPreviewHandle
} from '@/application/ports/CallMedia'
import {
  type CallServer,
  type CallServerResult,
  type Calls
} from '@/application/ports/Calls'
import {
  type MeetCall,
  type MeetingActions
} from '@/application/ports/MeetingActions'
import {
  type CallCaption,
  type CallChoice,
  type CallDeviceKind,
  type CallDevices,
  type CallError,
  type CallMember,
  type CallRing,
  type CallTile,
  type MeetActionError,
  type RecordingMode
} from '@/domain/call'
import { type Result } from '@/domain/result'

export class InMemoryCalls implements Calls {
  focusUrl: string | null = 'https://rtc.test/jwt'
  serverError: CallError | null = null
  serverStatus: number | null = null
  serverToken: string | null = null
  joinError: CallError | null = null
  readonly members = new Map<string, CallMember[]>()
  readonly joined: {
    roomId: string
    isVideo: boolean
    isRinging: boolean
    isQuiet?: true
    isEncrypted: boolean
  }[] = []
  readonly left: string[] = []
  readonly joinedElsewhere = new Set<string>()
  readonly threadRoots: { roomId: string; text: string }[] = []
  readonly encryptedRooms = new Set<string>()
  readonly rung = new Set<string>()
  readonly mediaKeys = new Map<
    string,
    { key: Uint8Array; index: number; participantId: string }[]
  >()

  subscribeMediaKeys(
    roomId: string,
    listener: (key: Uint8Array, index: number, participantId: string) => void
  ): () => void {
    for (const { key, index, participantId } of this.mediaKeys.get(roomId) ??
      []) {
      listener(key, index, participantId)
    }
    return () => undefined
  }
  readonly #listeners = new Set<() => void>()

  saveCallThreadRoot(roomId: string, text: string): Promise<void> {
    this.threadRoots.push({ roomId, text })
    return Promise.resolve()
  }

  readonly #inCall = new Set<string>()

  fetchIsJoined(roomId: string): Promise<boolean> {
    return Promise.resolve(
      this.joinedElsewhere.has(roomId) || this.#inCall.has(roomId)
    )
  }

  fetchFocusUrl(): Promise<string | null> {
    return Promise.resolve(this.focusUrl)
  }

  fetchCallServer(roomId: string): Promise<CallServerResult> {
    return Promise.resolve(
      this.serverError
        ? {
            ok: false,
            error: this.serverError,
            ...(this.serverStatus !== null && { status: this.serverStatus })
          }
        : {
            ok: true,
            server: {
              url: 'wss://sfu.test',
              token: this.serverToken ?? `t-${roomId}`,
              isEncrypted: this.encryptedRooms.has(roomId)
            }
          }
    )
  }

  saveJoin(
    roomId: string,
    _focusUrl: string,
    options: {
      isVideo: boolean
      isRinging: boolean
      isQuiet?: true
      isEncrypted: boolean
    }
  ): Promise<Result<CallError>> {
    if (this.joinError) {
      return Promise.resolve({ ok: false, error: this.joinError })
    }
    this.joined.push({ roomId, ...options })
    this.#inCall.add(roomId)
    return Promise.resolve({ ok: true })
  }

  fetchCallEncryption(roomId: string): Promise<boolean> {
    return Promise.resolve(this.encryptedRooms.has(roomId))
  }

  saveLeave(roomId: string): Promise<void> {
    this.left.push(roomId)
    this.#inCall.delete(roomId)
    return Promise.resolve()
  }

  fetchCallMembers(roomId: string): Promise<readonly CallMember[]> {
    return Promise.resolve(this.members.get(roomId) ?? [])
  }

  fetchActiveCallRoomIds(): Promise<readonly string[]> {
    return Promise.resolve(
      [...this.members].filter(([, list]) => list.length > 0).map(([id]) => id)
    )
  }

  readonly leftAt = new Map<string, number>()

  fetchLeftAt(roomId: string): Promise<number | null> {
    return Promise.resolve(this.leftAt.get(roomId) ?? null)
  }

  readonly declines = new Set<string>()
  readonly ownRingsDeclined = new Set<string>()

  fetchRings(): Promise<readonly CallRing[]> {
    return Promise.resolve(
      [...this.rung].map(roomId => ({
        roomId,
        eventId: `$ring:${roomId}`,
        until: Number.MAX_SAFE_INTEGER,
        isDeclined: this.declines.has(roomId)
      }))
    )
  }

  saveDecline(roomId: string): Promise<void> {
    if (this.rung.has(roomId)) this.declines.add(roomId)
    return Promise.resolve()
  }

  fetchIsRingDeclined(roomId: string): Promise<boolean> {
    return Promise.resolve(this.ownRingsDeclined.has(roomId))
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  notify(): void {
    this.#listeners.forEach(listener => {
      listener()
    })
  }
}

export class InMemoryCallMedia implements CallMedia {
  connectError: 'media_failed' | 'connection_failed' | null = null
  screenRefused = false
  connected: { server: CallServer; choice: CallChoice } | null = null
  readonly toggles: string[] = []

  connect(
    server: CallServer,
    choice: CallChoice
  ): Promise<Result<'media_failed' | 'connection_failed'>> {
    if (this.connectError) {
      return Promise.resolve({ ok: false, error: this.connectError })
    }
    this.connected = { server, choice }
    return Promise.resolve({ ok: true })
  }

  disconnect(): Promise<void> {
    this.connected = null
    return Promise.resolve()
  }

  readonly keys: { index: number; participantId: string }[] = []

  setMediaKey(_key: Uint8Array, index: number, participantId: string): void {
    this.keys.push({ index, participantId })
  }

  devicesRefused = false

  setMicrophone(isOn: boolean): Promise<boolean> {
    this.toggles.push(`microphone:${String(isOn)}`)
    return Promise.resolve(!this.devicesRefused)
  }

  setCamera(isOn: boolean): Promise<boolean> {
    this.toggles.push(`camera:${String(isOn)}`)
    return Promise.resolve(!this.devicesRefused)
  }

  setScreenShare(isOn: boolean): Promise<boolean> {
    this.toggles.push(`screen:${String(isOn)}`)
    return Promise.resolve(!this.screenRefused)
  }

  fetchDevices(): Promise<CallDevices> {
    return Promise.resolve({ devices: [], activeId: null })
  }

  readonly switches: string[] = []

  switchDevice(kind: CallDeviceKind, deviceId: string): Promise<boolean> {
    this.switches.push(`${kind}:${deviceId}`)
    return Promise.resolve(!this.devicesRefused)
  }

  isBackgroundSupported = true
  backgroundRefused = false
  kept: 'none' | 'blur-light' | 'blur-strong' = 'none'
  readonly backgrounds: string[] = []

  supportsBackgroundEffect(): Promise<boolean> {
    return Promise.resolve(this.isBackgroundSupported)
  }

  backgroundEffect(): 'none' | 'blur-light' | 'blur-strong' {
    return this.kept
  }

  setBackgroundEffect(
    effect: 'none' | 'blur-light' | 'blur-strong'
  ): Promise<boolean> {
    this.backgrounds.push(effect)
    if (this.backgroundRefused || !this.isBackgroundSupported) {
      return Promise.resolve(false)
    }
    this.kept = effect
    const preview = this.previews.at(-1)
    if (preview && !preview.isClosed) preview.effect = effect
    return Promise.resolve(true)
  }

  previewRefused = false
  readonly previews: {
    deviceId: string | undefined
    effect: 'none' | 'blur-light' | 'blur-strong'
    elements: Set<HTMLMediaElement>
    isClosed: boolean
  }[] = []

  openCameraPreview(deviceId?: string): Promise<CameraPreviewHandle | null> {
    if (this.previewRefused) return Promise.resolve(null)
    const former = this.previews.at(-1)
    if (former) former.isClosed = true
    const preview = {
      deviceId,
      effect: this.kept,
      elements: new Set<HTMLMediaElement>(),
      isClosed: false
    }
    this.previews.push(preview)
    return Promise.resolve({
      attach: element => {
        preview.elements.add(element)
        return () => {
          preview.elements.delete(element)
        }
      },
      close: () => {
        preview.isClosed = true
      }
    })
  }

  readonly tileList: CallTile[] = []
  recording: RecordingMode | null = null
  readonly captionList: CallCaption[] = []

  tiles(): readonly CallTile[] {
    return this.tileList
  }

  isAudioBlocked(): boolean {
    return false
  }

  startAudio(): Promise<void> {
    return Promise.resolve()
  }

  recordingMode(): RecordingMode | null {
    return this.recording
  }

  captions(): readonly CallCaption[] {
    return this.captionList
  }

  attach(): () => void {
    return () => undefined
  }

  readonly #listeners = new Set<() => void>()

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  readonly #disconnectListeners = new Set<(reason: string) => void>()

  subscribeDisconnected(listener: (reason: string) => void): () => void {
    this.#disconnectListeners.add(listener)
    return () => {
      this.#disconnectListeners.delete(listener)
    }
  }

  emitDisconnected(reason: string): void {
    this.#disconnectListeners.forEach(listener => {
      listener(reason)
    })
  }

  notifyChange(): void {
    this.#listeners.forEach(listener => {
      listener()
    })
  }
}

export class InMemoryMeetingActions implements MeetingActions {
  error: MeetActionError | null = null
  expiredToken: string | null = null
  readonly otherCallTokens = new Set<string>()

  isExpired(call: MeetCall): boolean {
    return call.token === this.expiredToken
  }

  isSameCall(call: MeetCall, other: MeetCall): boolean {
    return (
      this.otherCallTokens.has(call.token) ===
      this.otherCallTokens.has(other.token)
    )
  }
  readonly actions: string[] = []

  startRecording(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#record('recording:start', call)
  }

  stopRecording(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#record('recording:stop', call)
  }

  startSubtitles(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#record('subtitles:start', call)
  }

  startTranscription(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#record('transcription:start', call)
  }

  stopTranscription(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#record('transcription:stop', call)
  }

  setHandRaised(
    call: MeetCall,
    isRaised: boolean
  ): Promise<Result<MeetActionError>> {
    return this.#record(`hand:${String(isRaised)}`, call)
  }

  #record(action: string, call: MeetCall): Promise<Result<MeetActionError>> {
    this.actions.push(`${action}@${call.token}`)
    const error =
      this.error ?? (call.token === this.expiredToken ? 'meet_forbidden' : null)
    return Promise.resolve(error ? { ok: false, error } : { ok: true })
  }
}
