import { type CallServer } from '@/application/ports/Calls'
import {
  type CallBackgroundEffect,
  type CallCaption,
  type CallChoice,
  type CallDeviceKind,
  type CallDevices,
  type CallError,
  type CallTile,
  type RecordingMode
} from '@/domain/call'
import { type Result } from '@/domain/result'

/** The camera of the screen before a call, opened outside any call. */
export interface CameraPreviewHandle {
  /**
   * Plays the camera in a video element, with the background effect kept by
   * this browser; a later setBackgroundEffect shows in it. Returns the detach.
   */
  attach(element: HTMLMediaElement): () => void
  /** Puts the camera out, and its processing. Calling it twice is harmless. */
  close(): void
}

/** The media of the call the user is in (LiveKit): one call at a time. */
export interface CallMedia {
  /** Starts loading the code of the media, if it is lazy. Never throws. */
  preload?(): void
  connect(
    server: CallServer,
    choice: CallChoice
  ): Promise<Result<Extract<CallError, 'media_failed' | 'connection_failed'>>>
  disconnect(): Promise<void>
  /**
   * Tells the media lost the call without `disconnect()` being asked (the
   * server, the network), with the name of the reason, `UNKNOWN` when there is
   * none. Nothing is said for the app's own `disconnect()`.
   */
  subscribeDisconnected(listener: (reason: string) => void): () => void
  /** A media key of a participant (end-to-end encrypted calls). */
  setMediaKey(key: Uint8Array, index: number, participantId: string): void
  /** False when the browser refused the microphone (permission, device). */
  setMicrophone(isOn: boolean): Promise<boolean>
  /** False when the browser refused the camera. */
  setCamera(isOn: boolean): Promise<boolean>
  /** False when the browser or the user refused to share a screen. */
  setScreenShare(isOn: boolean): Promise<boolean>
  /**
   * The devices of a kind, read when asked: one may have been plugged in.
   * Asks the browser for the permission their names need. No output in a
   * browser that cannot choose one.
   */
  fetchDevices(kind: CallDeviceKind): Promise<CallDevices>
  /**
   * Changes the device during the call, and for the next calls of this browser
   * (D573); false when the browser refused it, and nothing is kept.
   */
  switchDevice(kind: CallDeviceKind, deviceId: string): Promise<boolean>
  /**
   * The browser can process the camera (blur): false hides the choice. Asked
   * once the media is loaded, so nothing of the processing is in the first page.
   */
  supportsBackgroundEffect(): Promise<boolean>
  /** The effect this browser keeps for the camera; `none` when never chosen. */
  backgroundEffect(): CallBackgroundEffect
  /**
   * Chooses the effect, in a call or before it (it shows in the open preview), and keeps it for the next
   * calls of this browser; false when the browser cannot process the camera or
   * the effect could not start (nothing is kept then).
   */
  setBackgroundEffect(effect: CallBackgroundEffect): Promise<boolean>
  /**
   * Opens the camera for the preview before a call, with the effect kept;
   * null when the browser refused the camera. One preview at a time: opening
   * another closes the former. A blur that cannot start leaves it clear.
   */
  openCameraPreview(deviceId?: string): Promise<CameraPreviewHandle | null>
  /** The people and shared screens of the call, the user first. */
  tiles(): readonly CallTile[]
  /** What records the call, as the call server says: never assumed. */
  recordingMode(): RecordingMode | null
  /** The last lines of the live captions, oldest first. */
  captions(): readonly CallCaption[]
  /**
   * The browser keeps the sound of the others silent: no click on the page yet,
   * and no microphone open (refused or off), as after a click on a notification.
   */
  isAudioBlocked(): boolean
  /** Plays that sound: only from a click, the browser refuses it otherwise. */
  startAudio(): Promise<void>
  /** Plays the video (or audio) of a tile in an element; returns the detach. */
  attach(tileId: string, element: HTMLMediaElement): () => void
  subscribe(listener: () => void): () => void
}
