import { type CallServer } from '@/application/ports/Calls'
import {
  type CallCaption,
  type CallChoice,
  type CallError,
  type CallTile,
  type MediaDevice
} from '@/domain/call'
import { type Result } from '@/domain/result'

/** The media of the call the user is in (LiveKit): one call at a time. */
export interface CallMedia {
  connect(
    server: CallServer,
    choice: CallChoice
  ): Promise<Result<Extract<CallError, 'media_failed' | 'connection_failed'>>>
  disconnect(): Promise<void>
  /** A media key of a participant (end-to-end encrypted calls). */
  setMediaKey(key: Uint8Array, index: number, participantId: string): void
  /** False when the browser refused the microphone (permission, device). */
  setMicrophone(isOn: boolean): Promise<boolean>
  /** False when the browser refused the camera. */
  setCamera(isOn: boolean): Promise<boolean>
  /** False when the browser or the user refused to share a screen. */
  setScreenShare(isOn: boolean): Promise<boolean>
  /** Microphones and cameras; labels need a permission already given. */
  fetchDevices(): Promise<{
    audioInputs: readonly MediaDevice[]
    videoInputs: readonly MediaDevice[]
  }>
  /** The people and shared screens of the call, the user first. */
  tiles(): readonly CallTile[]
  /** The call is being recorded, as the call server says: never assumed. */
  isRecording(): boolean
  /** The last lines of the live captions, oldest first. */
  captions(): readonly CallCaption[]
  /** Plays the video (or audio) of a tile in an element; returns the detach. */
  attach(tileId: string, element: HTMLMediaElement): () => void
  subscribe(listener: () => void): () => void
}
