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

export interface CameraPreviewHandle {
  attach(element: HTMLMediaElement): () => void
  close(): void
}

export interface CallMedia {
  preload?(): void
  connect(
    server: CallServer,
    choice: CallChoice
  ): Promise<Result<Extract<CallError, 'media_failed' | 'connection_failed'>>>
  disconnect(): Promise<void>
  subscribeDisconnected(listener: (reason: string) => void): () => void
  setMediaKey(key: Uint8Array, index: number, participantId: string): void
  setMicrophone(isOn: boolean): Promise<boolean>
  setCamera(isOn: boolean): Promise<boolean>
  setScreenShare(isOn: boolean): Promise<boolean>
  fetchDevices(kind: CallDeviceKind): Promise<CallDevices>
  switchDevice(kind: CallDeviceKind, deviceId: string): Promise<boolean>
  supportsBackgroundEffect(): Promise<boolean>
  backgroundEffect(): CallBackgroundEffect
  setBackgroundEffect(effect: CallBackgroundEffect): Promise<boolean>
  openCameraPreview(deviceId?: string): Promise<CameraPreviewHandle | null>
  tiles(): readonly CallTile[]
  recordingMode(): RecordingMode | null
  captions(): readonly CallCaption[]
  isAudioBlocked(): boolean
  startAudio(): Promise<void>
  attach(tileId: string, element: HTMLMediaElement): () => void
  subscribe(listener: () => void): () => void
}
